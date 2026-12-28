import type { AcaoAuditada } from '@shared/auditoria/acoes'
import type { EventoPendente } from '@shared/auditoria/gravar'
import { GERENTE_NO_BANCO, Papel, type PapelInterno, papelVigente } from '@shared/auth/Papel'
import {
	cliente,
	documento,
	documentoPersonalizado,
	ETAPAS_ENCERRADAS,
	empreendimento,
	interesse,
	lead,
	negociacao,
	preAnalise,
	processoCaixa,
	retornoCaixa,
	unidade,
	usuario,
} from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, eq, inArray, isNull, notInArray, type SQL } from 'drizzle-orm'
import type { TipoNotificacao } from './enums'
import {
	CLIENTE_SEM_NOME,
	diaEMes,
	etapaDoProcesso,
	hora,
	juntar,
	listarCampos,
	motivoDoFollowUp,
	nomeDaEtapa,
	rotuloDocumento,
	rotuloSolicitacao,
	tituloDoRetorno,
} from './textos'

/** Quem agiu, já resolvido pela gravação do evento — a regra não relê o `ctx`. */
export interface AutorDoEvento {
	tipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
	id: string | null
	nome: string | null
	/** A gerente que agiu no modo corretor (task 118, passo 3; `papelReal` do contexto). */
	noModoCorretor?: true
	/** O papel com que agiu, como a auditoria gravou (`autor_papel`); nulo fora de usuário. */
	papel?: string | null
}

/** O que uma ação avisa, e a quem. Tirar o autor e os inativos é da derivação, não da regra. */
export interface Aviso {
	tipo: TipoNotificacao
	titulo: string
	descricao: string
	destinatarios: readonly string[]
	/**
	 * Para onde a notificação leva, quando não é a entidade do evento: o aviso da correção nasce de um
	 * pedido do titular, que corretor e correspondente não abrem — ele aponta para o cliente.
	 */
	alvo?: { entidade: string; entidadeId: string }
	/**
	 * Os destinatários recebem o aviso mesmo sendo quem agiu. Só para o aviso cujo próximo passo é do próprio autor:
	 * o da órfã, em que o Gerente que a deixou é quem atribui (sem isto, com um Gerente só, ninguém era avisado), e o
	 * pedido ao Gerente feito pela própria gerente no modo corretor (`daGerenteNoModo`).
	 */
	incluiAutor?: true
}

/**
 * O que a gerente pede "ao Gerente" no modo corretor (task 118, passo 3) avisa a ela também: é ela quem decide no modo
 * gerente, e com uma gerente só a derivação, que tira quem agiu, não avisava ninguém enquanto a tela dizia que o Gerente
 * foi avisado. Do corretor, nada muda.
 */
function daGerenteNoModo(autor: AutorDoEvento): { incluiAutor?: true } {
	return autor.noModoCorretor ? { incluiAutor: true } : {}
}

/**
 * Uma regra lê o que precisa pela transação da ação e diz o aviso — ou `null` quando a ação não
 * avisa ninguém desta vez. Linha que não existe (repositório Mock, sem banco) também é `null`.
 *
 * Uma lista de avisos é para quando o mesmo evento leva destinatários diferentes a lugares
 * diferentes (o `alvo` de cada um): o cancelamento manda o correspondente ao processo e o corretor
 * à negociação. As demais regras devolvem um aviso só, como sempre.
 */
type Regra = (
	evento: EventoPendente,
	autor: AutorDoEvento,
	tx: Transaction,
) => Promise<Aviso | readonly Aviso[] | null>

async function gerentesAtivos(tx: Transaction): Promise<string[]> {
	const linhas = await tx
		.select({ id: usuario.id })
		.from(usuario)
		.where(and(inArray(usuario.papel, [...GERENTE_NO_BANCO]), eq(usuario.ativo, true)))
	return linhas.map(linha => linha.id)
}

/**
 * O responsável, se ainda está ativo; senão os Gerentes. Correspondente ou corretor
 * desativado sem redistribuição não pode fazer o aviso sumir — o documento ficaria sem revisor e
 * o retorno da Caixa sem ninguém que o leia.
 */
async function responsavelOuGerentes(responsavelId: string | null, tx: Transaction): Promise<string[]> {
	if (responsavelId) {
		const [ativo] = await tx
			.select({ id: usuario.id })
			.from(usuario)
			.where(and(eq(usuario.id, responsavelId), eq(usuario.ativo, true)))
		if (ativo) return [ativo.id]
	}
	return gerentesAtivos(tx)
}

async function nomeDoCliente(clienteId: string | null, tx: Transaction): Promise<string> {
	if (!clienteId) return CLIENTE_SEM_NOME
	const [linha] = await tx.select({ nome: cliente.nome }).from(cliente).where(eq(cliente.id, clienteId))
	return linha?.nome ?? CLIENTE_SEM_NOME
}

/** O texto da preferência de andar (task 93), como a tela mostra. */
const PREFERENCIA_DESCRITA: Record<string, string> = {
	TERREO: 'térreo',
	INTERMEDIARIO: 'andar intermediário',
	ULTIMO: 'último andar',
}

/**
 * "Residencial Atlântico · A · 101" no que veio de antes, com unidade; "Residencial Atlântico · térreo"
 * no novo (task 93), que aponta o empreendimento e a preferência de andar.
 */
async function alvoDescrito(
	alvo: { unidadeId: string | null; empreendimentoId: string; preferenciaAndar: string | null },
	tx: Transaction,
): Promise<string | null> {
	if (alvo.unidadeId) {
		const [linha] = await tx
			.select({ empreendimento: empreendimento.nome, bloco: unidade.bloco, numero: unidade.numero })
			.from(unidade)
			.innerJoin(empreendimento, eq(empreendimento.id, unidade.empreendimentoId))
			.where(eq(unidade.id, alvo.unidadeId))
		return linha ? juntar(linha.empreendimento, linha.bloco, linha.numero) : null
	}
	const [linha] = await tx
		.select({ nome: empreendimento.nome })
		.from(empreendimento)
		.where(eq(empreendimento.id, alvo.empreendimentoId))
	const preferencia = alvo.preferenciaAndar ? PREFERENCIA_DESCRITA[alvo.preferenciaAndar] : undefined
	return linha ? juntar(linha.nome, preferencia ?? null) : null
}

/**
 * O corretor e o correspondente da negociação **ativa** do cliente — os donos do documento sem
 * negociação, o mesmo recorte de `AcessoAoDocumento`. `shared` não importa `@negociacao`, então
 * "ativa" vem de `ETAPAS_ENCERRADAS`, do schema, como em `DrizzleClienteRepository`.
 */
async function negociacaoAtivaDoCliente(
	clienteId: string,
	tx: Transaction,
): Promise<{ corretorId: string; correspondenteId: string | null } | null> {
	const [linha] = await tx
		.select({ corretorId: negociacao.corretorId, correspondenteId: negociacao.correspondenteId })
		.from(negociacao)
		.where(and(eq(negociacao.clienteId, clienteId), notInArray(negociacao.etapa, [...ETAPAS_ENCERRADAS])))
	return linha ?? null
}

async function corretorDaCarteira(clienteId: string, tx: Transaction): Promise<string | null> {
	const [linha] = await tx
		.select({ corretorId: cliente.corretorId })
		.from(cliente)
		.where(eq(cliente.id, clienteId))
	return linha?.corretorId ?? null
}

/**
 * O correspondente da pré-análise **aberta** do cliente (task 106.5): o que tem acesso aos documentos do onboarding
 * enquanto não há negociação com correspondente. `null` sem pré-análise, encerrada ou órfã.
 */
export async function correspondenteDaPreAnaliseAberta(
	clienteId: string,
	tx: Transaction,
): Promise<string | null> {
	const [linha] = await tx
		.select({ correspondenteId: preAnalise.correspondenteId })
		.from(preAnalise)
		.where(and(eq(preAnalise.clienteId, clienteId), isNull(preAnalise.encerradaEm)))
	return linha?.correspondenteId ?? null
}

/**
 * Quem revisa documento é quem `AprovarDocumento` aceita: o correspondente da negociação e, sem
 * negociação (onboarding), o correspondente da negociação ativa do cliente (fase 1B) ou, sem ele, o da
 * pré-análise aberta (task 106.5, E-10: o reenvio avisa quem está analisando).
 *
 * Sem correspondente, ninguém é avisado: o documento espera a sinalização "documentação anexada"
 * (fase 1D), que atribui o correspondente e o avisa da leva inteira (`processoAtribuido`). Avisar
 * os Gerentes aqui os chamaria a revisar o que a decisão 3 tirou deles. Correspondente
 * inativo passa o aviso aos Gerentes, como toda regra daqui.
 * Pedido repetido (`retomada`) e anexo que não chegou à revisão não avisam.
 */
const documentoParaRevisar: Regra = async (evento, autor, tx) => {
	const { tipo, situacao, retomada } = evento.dados as { tipo: string; situacao: string; retomada?: boolean }
	if (situacao !== 'AGUARDANDO_REVISAO' || retomada === true) return null

	const [linha] = await tx
		.select({
			negociacaoId: documento.negociacaoId,
			clienteId: documento.clienteId,
			correspondenteId: negociacao.correspondenteId,
			nomePersonalizado: documento.nomePersonalizado,
		})
		.from(documento)
		.leftJoin(negociacao, eq(negociacao.id, documento.negociacaoId))
		.where(eq(documento.id, evento.entidadeId))
	if (!linha) return null

	const correspondenteId = linha.negociacaoId
		? linha.correspondenteId
		: ((await negociacaoAtivaDoCliente(linha.clienteId, tx))?.correspondenteId ??
			(await correspondenteDaPreAnaliseAberta(linha.clienteId, tx)))
	if (!correspondenteId) return null

	const quem =
		autor.tipo === 'USUARIO' ? `anexado por ${autor.nome ?? 'alguém da equipe'}` : 'enviado pelo cliente'
	return {
		tipo: 'DOCUMENTO_PARA_REVISAR',
		titulo: 'Documento para revisar',
		// o personalizado (task 89) vai pelo nome que alguém deu a ele
		descricao: `${linha.nomePersonalizado ?? rotuloDocumento(tipo)} de ${await nomeDoCliente(evento.clienteId, tx)}, ${quem}`,
		destinatarios: await responsavelOuGerentes(correspondenteId, tx),
		...daGerenteNoModo(autor),
	}
}

/**
 * O "Solicitar correção" da C03 (`DevolverDocumento`): o motivo vira tarefa do corretor, e a tela
 * promete que ele "é avisado na hora". Vai ao corretor da negociação do documento; sem negociação
 * (onboarding), ao da negociação **ativa** do cliente — um dono só, o mesmo do acesso e da fila.
 * Sem negociação ativa, o documento é da pré-análise (task 106.5, E-10): vai ao corretor da carteira, que
 * fala com o cliente; sem corretor na carteira, ninguém é avisado (o cliente vê a devolução no app).
 * Corretor inativo passa o aviso aos Gerentes.
 *
 * O `alvo` é o cliente, não o documento: o corretor vê a correção na B09 (documentos do cliente) e
 * na B08, e não abre documento solto.
 *
 * O tipo é `PENDENCIA_DO_CORRESPONDENTE`, o mesmo da inconformidade em `retornoDaCaixa`: é
 * tarefa do corretor que veio do correspondente, e um tipo novo pediria migration de enum e uma
 * linha a mais na G04 para dizer a mesma coisa.
 */
const documentoDevolvido: Regra = async (evento, _autor, tx) => {
	const { tipo, motivo } = evento.dados as { tipo: string; motivo: string }
	const [linha] = await tx
		.select({
			clienteId: documento.clienteId,
			negociacaoId: documento.negociacaoId,
			corretorDaNegociacao: negociacao.corretorId,
			nomePersonalizado: documento.nomePersonalizado,
		})
		.from(documento)
		.leftJoin(negociacao, eq(negociacao.id, documento.negociacaoId))
		.where(eq(documento.id, evento.entidadeId))
	if (!linha) return null

	const corretorId = linha.negociacaoId
		? linha.corretorDaNegociacao
		: ((await negociacaoAtivaDoCliente(linha.clienteId, tx))?.corretorId ??
			(await corretorDaCarteira(linha.clienteId, tx)))
	if (!corretorId) return null

	return {
		tipo: 'PENDENCIA_DO_CORRESPONDENTE',
		titulo: 'Correção de documento solicitada',
		descricao: `${linha.nomePersonalizado ?? rotuloDocumento(tipo)} de ${await nomeDoCliente(evento.clienteId, tx)} · ${motivo}`,
		destinatarios: await responsavelOuGerentes(corretorId, tx),
		alvo: { entidade: 'cliente', entidadeId: linha.clienteId },
	}
}

/**
 * O "Pedir documento" (task 89): o pedido de documento personalizado é tarefa do corretor da negociação,
 * que fala com o cliente, e ele "é avisado" como na correção (`documentoDevolvido`, o mesmo tipo
 * `PENDENCIA_DO_CORRESPONDENTE`). Quem pediu foi o próprio corretor: a derivação tira o autor, e ninguém
 * mais é avisado. O nome e a descrição vêm da vaga, e não do evento (texto livre fica fora da auditoria).
 */
const documentoPedido: Regra = async (evento, _autor, tx) => {
	const [linha] = await tx
		.select({
			clienteId: documentoPersonalizado.clienteId,
			nome: documentoPersonalizado.nome,
			descricao: documentoPersonalizado.descricao,
			corretorId: negociacao.corretorId,
		})
		.from(documentoPersonalizado)
		.innerJoin(negociacao, eq(negociacao.id, documentoPersonalizado.negociacaoId))
		.where(eq(documentoPersonalizado.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'PENDENCIA_DO_CORRESPONDENTE',
		titulo: 'Documento pedido',
		descricao: `${linha.nome} de ${await nomeDoCliente(linha.clienteId, tx)} · ${linha.descricao}`,
		destinatarios: await responsavelOuGerentes(linha.corretorId, tx),
		alvo: { entidade: 'cliente', entidadeId: linha.clienteId },
	}
}

/**
 * A conformidade avisa o corretor da negociação e, quando abriu o financeiro, quem o registra. "Não está em conformidade" só vira tarefa dele
 * ("pendência do correspondente") quando o correspondente passa a correção a ele
 * (`abrePendencia`); a que o correspondente resolve sozinho não avisa ninguém. Corretor inativo
 * passa o aviso aos Gerentes.
 *
 * O aviso do corretor abre a negociação (a B08, onde estão o painel do financiamento e a correção), como
 * o da simulação pronta; o processo (a C02) é do correspondente, e o e-mail caía em `/dwhub` (task 43).
 */
const retornoDaCaixa: Regra = async (evento, _autor, tx) => {
	const { tipoRetorno, abrePendencia, financeiroId } = evento.dados as {
		tipoRetorno: string
		abrePendencia: boolean
		financeiroId?: string
	}
	if (tipoRetorno === 'INCONFORMIDADE' && !abrePendencia) return null
	const [linha] = await tx
		.select({
			negociacaoId: negociacao.id,
			corretorId: negociacao.corretorId,
			unidadeId: negociacao.unidadeId,
			empreendimentoId: negociacao.empreendimentoId,
			preferenciaAndar: negociacao.preferenciaAndar,
		})
		.from(processoCaixa)
		.innerJoin(negociacao, eq(negociacao.id, processoCaixa.negociacaoId))
		.where(eq(processoCaixa.id, evento.entidadeId))
	if (!linha) return null

	const nome = await nomeDoCliente(evento.clienteId, tx)
	const destinatarios = await responsavelOuGerentes(linha.corretorId, tx)
	const daNegociacao = { entidade: 'negociacao', entidadeId: linha.negociacaoId }
	if (tipoRetorno === 'INCONFORMIDADE') {
		return {
			tipo: 'PENDENCIA_DO_CORRESPONDENTE',
			titulo: 'Não está em conformidade',
			descricao: `${nome} · o correspondente pediu correção`,
			destinatarios,
			alvo: daNegociacao,
		}
	}
	const descricao = juntar(nome, await alvoDescrito(linha, tx))
	const doCorretor: Aviso = {
		tipo: 'RETORNO_DA_CAIXA',
		titulo: tituloDoRetorno(tipoRetorno),
		descricao,
		destinatarios,
		alvo: daNegociacao,
	}
	if (!financeiroId) return doCorretor
	return [await vendaProntaParaOFinanceiro(financeiroId, descricao, tx), doCorretor]
}

/**
 * A conformidade que abriu o financeiro (task 68) avisa quem o registra (task 69): o financeiro; sem
 * nenhum ativo, os Gerentes, que também registram. O tipo é o mesmo ("Conformidade" na G04): um tipo
 * novo pediria migration de enum para dizer que a venda ficou conforme. O alvo é o financeiro, e o
 * e-mail leva à fila (`caminhoNoHub`). No retorno do banco, vem antes do aviso do corretor: com o corretor
 * inativo e sem financeiro ativo, os dois caem nos Gerentes, e a derivação fica com o primeiro — o que leva à fila.
 */
async function vendaProntaParaOFinanceiro(
	financeiroId: string,
	descricao: string,
	tx: Transaction,
): Promise<Aviso> {
	return {
		tipo: 'RETORNO_DA_CAIXA',
		titulo: 'Venda pronta para o financeiro',
		descricao,
		destinatarios: await financeirosOuGerentes(tx),
		alvo: { entidade: 'financeiro', entidadeId: financeiroId },
	}
}

/**
 * A conformidade do "Avançar para…" da gerente (21/12) abre o financeiro como o retorno do banco, e avisa quem o
 * registra do mesmo jeito (revisão antes da PR: o financeiro aberto pelo forçar ficava sem aviso). O corretor e o
 * correspondente já recebem o aviso da gerente (`avisoDaGerente`). Só o evento do processo leva `financeiroId`,
 * inclusive o do processo que o forçar da negociação levou junto (`pelaNegociacao`).
 */
const financeiroPeloForcar: Regra = async (evento, _autor, tx) => {
	const { entidade, financeiroId } = evento.dados as { entidade: string; financeiroId?: string }
	if (entidade !== 'processo_caixa' || !financeiroId) return null
	const [linha] = await tx
		.select({
			unidadeId: negociacao.unidadeId,
			empreendimentoId: negociacao.empreendimentoId,
			preferenciaAndar: negociacao.preferenciaAndar,
		})
		.from(processoCaixa)
		.innerJoin(negociacao, eq(negociacao.id, processoCaixa.negociacaoId))
		.where(eq(processoCaixa.id, evento.entidadeId))
	if (!linha) return null
	const descricao = juntar(await nomeDoCliente(evento.clienteId, tx), await alvoDescrito(linha, tx))
	return vendaProntaParaOFinanceiro(financeiroId, descricao, tx)
}

/** Quem registra o financeiro: o papel financeiro, ativo; sem nenhum, os Gerentes. */
async function financeirosOuGerentes(tx: Transaction): Promise<string[]> {
	const linhas = await tx
		.select({ id: usuario.id })
		.from(usuario)
		.where(and(eq(usuario.papel, Papel.FINANCEIRO), eq(usuario.ativo, true)))
	return linhas.length > 0 ? linhas.map(linha => linha.id) : gerentesAtivos(tx)
}

/**
 * O corretor marcou "Corrigido" (`resolver_pendencia`): quem reenvia à análise é o correspondente,
 * e sem aviso o processo ficava parado em INCONFORME (anexo B, item 36). O aviso diz se ele já pode
 * reenviar ou quantas correções ainda estão com o corretor — `AvancarEtapaBancaria` recusa o
 * reenvio (CORRECAO_EM_ABERTO) até a última. O correspondente que marca ele mesmo sai como autor, na
 * derivação. O tipo é `RETORNO_DA_CAIXA` ("Conformidade" na G04): é a volta da inconformidade, e um
 * tipo novo pediria migration de enum. Correspondente ausente ou inativo passa o aviso aos Gerentes.
 * Só avisa com o processo INCONFORME: a correção antiga que a conformidade atropelou (antes da
 * recusa, CORRECAO_EM_ABERTO) ainda pode ser marcada num processo CONFORME, e lá não há o que reenviar.
 */
const correcaoFeita: Regra = async (evento, _autor, tx) => {
	const [linha] = await tx
		.select({ correspondenteId: negociacao.correspondenteId, etapa: processoCaixa.etapa })
		.from(processoCaixa)
		.innerJoin(negociacao, eq(negociacao.id, processoCaixa.negociacaoId))
		.where(eq(processoCaixa.id, evento.entidadeId))
	if (linha?.etapa !== 'INCONFORME') return null

	const abertas = (
		await tx
			.select({ id: retornoCaixa.id })
			.from(retornoCaixa)
			.where(
				and(
					eq(retornoCaixa.processoId, evento.entidadeId),
					eq(retornoCaixa.abrePendencia, true),
					isNull(retornoCaixa.resolvidoEm),
				),
			)
	).length
	const falta =
		abertas === 0
			? 'pronto para reenviar à análise'
			: `ainda ${abertas === 1 ? 'falta 1 correção' : `faltam ${abertas} correções`} com o corretor`
	return {
		tipo: 'RETORNO_DA_CAIXA',
		titulo: 'Correção feita pelo corretor',
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · ${falta}`,
		destinatarios: await responsavelOuGerentes(linha.correspondenteId, tx),
	}
}

/**
 * Sem corretor (o link sem código ainda não distribui) ou com ele inativo, o interesse não pode
 * sumir: vai ao Gerente.
 */
const interesseNovo: Regra = async (evento, _autor, tx) => {
	const [linha] = await tx
		.select({
			corretorId: interesse.corretorId,
			unidadeId: interesse.unidadeId,
			empreendimentoId: interesse.empreendimentoId,
			preferenciaAndar: interesse.preferenciaAndar,
		})
		.from(interesse)
		.where(eq(interesse.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'INTERESSE_NOVO',
		titulo: 'Interesse novo',
		descricao: juntar(await nomeDoCliente(evento.clienteId, tx), await alvoDescrito(linha, tx)),
		destinatarios: await responsavelOuGerentes(linha.corretorId, tx),
	}
}

/**
 * A liberação de acesso depois do prazo espera decisão do Gerente.
 * Desde a fase 1A é o único pedido que `AbrirSolicitacao` abre; troca e cancelamento são diretos.
 */
const solicitacaoAdministrativa: Regra = async (evento, autor, tx) => {
	const { tipo } = evento.dados as { tipo: string }
	return {
		tipo: 'SOLICITACAO_ADMINISTRATIVA',
		titulo: 'Solicitação ao Gerente',
		descricao: `${autor.nome ?? 'Um corretor'} pediu ${rotuloSolicitacao(tipo)} para ${await nomeDoCliente(evento.clienteId, tx)}`,
		destinatarios: await gerentesAtivos(tx),
		...daGerenteNoModo(autor),
	}
}

/**
 * Decisão 7a: depois do contrato assinado o corretor não cancela, avisa quem cancela: os Gerentes.
 * O evento é da negociação, então a notificação abre a negociação.
 */
const desistenciaAvisada: Regra = async (evento, autor, tx) => {
	const { motivo } = evento.dados as { motivo: string }
	const [linha] = await tx
		.select({ id: negociacao.id })
		.from(negociacao)
		.where(eq(negociacao.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'DESISTENCIA_AVISADA',
		titulo: 'Cliente quer desistir',
		descricao: `${autor.nome ?? 'O corretor'} avisou que ${await nomeDoCliente(evento.clienteId, tx)} quer desistir: ${motivo}`,
		destinatarios: await gerentesAtivos(tx),
		...daGerenteNoModo(autor),
	}
}

/**
 * Task 35: o Gerente manteve a venda depois do aviso de desistência. Avisa o corretor da negociação, que
 * avisou, de que a venda segue, com o que foi combinado; o aviso abre a negociação (a B08). Corretor inativo
 * não recebe, e ninguém recebe no lugar dele: não há o que fazer. O tipo é o do aviso de desistência (o
 * mesmo assunto, sem um tipo novo no banco); o título diz o que aconteceu.
 */
const vendaMantida: Regra = async (evento, autor, tx) => {
	const { motivo } = evento.dados as { motivo: string }
	const [linha] = await tx
		.select({ corretorId: usuario.id })
		.from(negociacao)
		.innerJoin(usuario, eq(usuario.id, negociacao.corretorId))
		.where(and(eq(negociacao.id, evento.entidadeId), eq(usuario.ativo, true)))
	if (!linha) return null

	return {
		tipo: 'DESISTENCIA_AVISADA',
		titulo: 'Venda mantida',
		descricao: `${autor.nome ?? 'O Gerente'} manteve a venda de ${await nomeDoCliente(evento.clienteId, tx)}: ${motivo}`,
		destinatarios: [linha.corretorId],
	}
}

/**
 * O cancelamento avisa quem perde trabalho com ele, cada um levado ao que é seu:
 * - O correspondente, quando o cancelamento encerrou um processo na Caixa — o aviso abre o
 *   processo (a C02), que é onde ele trabalha; a negociação ele não abre. Sem processo encerrado
 *   (`processoId` nulo) não há trabalho dele a largar.
 * - O corretor, quando quem cancelou foi o Gerente: em `CONTRATO_ASSINADO` só o Gerente cancela
 *   (decisão 7a), e o corretor, que avisou a desistência, precisa saber que ela foi acatada. O
 *   aviso abre a negociação, a entidade do evento. Antes disso quem cancela é o próprio corretor, e
 *   ninguém se avisa da própria ação.
 * Responsável inativo passa o aviso aos Gerentes, como o retorno da Caixa.
 */
const negociacaoCancelada: Regra = async (evento, autor, tx) => {
	const { de, motivo, processoId } = evento.dados as {
		de: string
		motivo: string
		processoId: string | null
	}
	const peloGerente = de === 'CONTRATO_ASSINADO'
	if (!processoId && !peloGerente) return null

	const [linha] = await tx
		.select({ correspondenteId: negociacao.correspondenteId, corretorId: negociacao.corretorId })
		.from(negociacao)
		.where(eq(negociacao.id, evento.entidadeId))
	if (!linha) return null

	const nome = await nomeDoCliente(evento.clienteId, tx)
	const avisos: Aviso[] = []
	if (processoId)
		avisos.push({
			tipo: 'NEGOCIACAO_CANCELADA',
			titulo: 'Negociação cancelada',
			descricao: `${nome} · processo de financiamento cancelado`,
			destinatarios: await responsavelOuGerentes(linha.correspondenteId, tx),
			alvo: { entidade: 'processo_caixa', entidadeId: processoId },
		})
	if (peloGerente)
		avisos.push({
			tipo: 'NEGOCIACAO_CANCELADA',
			titulo: 'Negociação cancelada',
			descricao: `${autor.nome ?? 'O Gerente'} cancelou a venda de ${nome}: ${motivo}`,
			destinatarios: await responsavelOuGerentes(linha.corretorId, tx),
		})
	return avisos
}

/**
 * A sinalização "documentação anexada" (fase 1D): o correspondente recebe a leva e o processo que
 * acabou de nascer. O aviso abre o processo (a C02), onde ele trabalha. Correspondente inativo —
 * só acontece com o que já estava na negociação antes da sinalização — passa aos Gerentes.
 */
const processoAtribuido: Regra = async (evento, autor, tx) => {
	const { processoId } = evento.dados as { processoId: string }
	const [linha] = await tx
		.select({ correspondenteId: negociacao.correspondenteId })
		.from(negociacao)
		.where(eq(negociacao.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'PROCESSO_ATRIBUIDO',
		titulo: 'Processo novo',
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · documentação anexada ${autor.nome ? `por ${autor.nome}` : 'pelo corretor'}`,
		destinatarios: await responsavelOuGerentes(linha.correspondenteId, tx),
		alvo: { entidade: 'processo_caixa', entidadeId: processoId },
	}
}

/**
 * A simulação ficou pronta (spec da simulação por PDF, decisão 10): o corretor mostra ao cliente.
 * Toda simulação registrada avisa — inclusive uma nova no mesmo processo. O aviso abre a
 * negociação (a B08, onde estão "Ver PDF" e "Baixar PDF"); o processo (a C02) é do correspondente.
 * Corretor inativo passa o aviso aos Gerentes, como o retorno da Caixa. Registrada pelo próprio corretor
 * (task 66), ninguém é avisado: a derivação tira o autor.
 */
const simulacaoPronta: Regra = async (evento, _autor, tx) => {
	const [linha] = await tx
		.select({
			negociacaoId: negociacao.id,
			corretorId: negociacao.corretorId,
			unidadeId: negociacao.unidadeId,
			empreendimentoId: negociacao.empreendimentoId,
			preferenciaAndar: negociacao.preferenciaAndar,
		})
		.from(processoCaixa)
		.innerJoin(negociacao, eq(negociacao.id, processoCaixa.negociacaoId))
		.where(eq(processoCaixa.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'SIMULACAO_PRONTA',
		titulo: 'Simulação pronta',
		descricao: juntar(await nomeDoCliente(evento.clienteId, tx), await alvoDescrito(linha, tx)),
		destinatarios: await responsavelOuGerentes(linha.corretorId, tx),
		alvo: { entidade: 'negociacao', entidadeId: linha.negociacaoId },
	}
}

/**
 * O correspondente liberou o formulário (marco 2 da task 03): o corretor baixa, imprime e leva ao
 * cliente. O aviso abre a negociação (a B08), como o da simulação pronta. Corretor inativo passa o
 * aviso aos Gerentes. Liberar de novo (o arquivo trocado) avisa de novo: é outro papel para imprimir.
 */
const formularioLiberado: Regra = async (evento, _autor, tx) => {
	const [linha] = await tx
		.select({
			negociacaoId: negociacao.id,
			corretorId: negociacao.corretorId,
			unidadeId: negociacao.unidadeId,
			empreendimentoId: negociacao.empreendimentoId,
			preferenciaAndar: negociacao.preferenciaAndar,
		})
		.from(processoCaixa)
		.innerJoin(negociacao, eq(negociacao.id, processoCaixa.negociacaoId))
		.where(eq(processoCaixa.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'FORMULARIO_LIBERADO',
		titulo: 'Formulário para assinar',
		descricao: juntar(await nomeDoCliente(evento.clienteId, tx), await alvoDescrito(linha, tx)),
		destinatarios: await responsavelOuGerentes(linha.corretorId, tx),
		alvo: { entidade: 'negociacao', entidadeId: linha.negociacaoId },
	}
}

/**
 * O corretor registrou o formulário assinado subindo o PDF (task 88, reunião de 08/10): quem manda ao
 * banco é o correspondente, e o aviso o leva ao processo (a C02, onde ele baixa o arquivo). O registro do
 * próprio correspondente, sem arquivo, não avisa ninguém: o papel já está com ele.
 *
 * O tipo é `DOCUMENTO_PARA_REVISAR`: é um documento que chegou para o correspondente, e um tipo novo
 * pediria migration de enum e uma linha a mais na G04 (a mesma escolha do `documentoDevolvido`).
 * Correspondente ausente ou inativo passa o aviso aos Gerentes.
 */
const assinadoPeloCorretor: Regra = async (evento, autor, tx) => {
	if ((evento.dados as { comArquivo?: boolean }).comArquivo !== true) return null
	const [linha] = await tx
		.select({ correspondenteId: negociacao.correspondenteId })
		.from(processoCaixa)
		.innerJoin(negociacao, eq(negociacao.id, processoCaixa.negociacaoId))
		.where(eq(processoCaixa.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'DOCUMENTO_PARA_REVISAR',
		titulo: 'Formulário assinado recebido',
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · ${autor.papel === Papel.GERENTE ? 'a gerente' : 'o corretor'} anexou o PDF assinado`,
		destinatarios: await responsavelOuGerentes(linha.correspondenteId, tx),
	}
}

/** O que o corretor lê no aviso da análise de crédito: o desfecho, nunca a condição (texto livre). */
const AVISO_DA_ANALISE: Record<string, { titulo: string; descricao: string }> = {
	APROVADO_30: {
		titulo: 'Crédito aprovado',
		descricao: '30% do imóvel financiado · a simulação vem a seguir',
	},
	APROVADO_25: {
		titulo: 'Crédito aprovado',
		descricao: '25% do imóvel financiado · a simulação vem a seguir',
	},
	RECUSADO: { titulo: 'Crédito recusado', descricao: 'o processo foi encerrado; converse com o cliente' },
	CONDICIONADO: {
		titulo: 'Crédito condicionado',
		descricao: 'o processo foi encerrado; a condição está na negociação',
	},
}

/**
 * A análise de crédito (task 65) avisa o corretor da negociação, que conversa com o cliente, e o leva
 * à negociação. O aprovado avisa também o correspondente, que simula a seguir, e o leva ao processo —
 * quando foi ele quem registrou, a derivação o tira. Corretor inativo passa o aviso aos Gerentes.
 *
 * O tipo é o `CONSULTA_DE_CREDITO`, que sobrou sem uso desde a task 58: é o aviso de crédito do Hub, e
 * um tipo novo pediria migration de enum e uma linha a mais na G04 para dizer a mesma coisa.
 */
const analiseDeCredito: Regra = async (evento, _autor, tx) => {
	const { resultado } = evento.dados as { resultado: string }
	const texto = AVISO_DA_ANALISE[resultado]
	const [linha] = await tx
		.select({
			negociacaoId: negociacao.id,
			corretorId: negociacao.corretorId,
			correspondenteId: negociacao.correspondenteId,
		})
		.from(processoCaixa)
		.innerJoin(negociacao, eq(negociacao.id, processoCaixa.negociacaoId))
		.where(eq(processoCaixa.id, evento.entidadeId))
	if (!linha || !texto) return null

	const descricao = `${await nomeDoCliente(evento.clienteId, tx)} · ${texto.descricao}`
	const avisos: Aviso[] = [
		{
			tipo: 'CONSULTA_DE_CREDITO',
			titulo: texto.titulo,
			descricao,
			destinatarios: await responsavelOuGerentes(linha.corretorId, tx),
			alvo: { entidade: 'negociacao', entidadeId: linha.negociacaoId },
		},
	]
	if (resultado.startsWith('APROVADO') && linha.correspondenteId)
		avisos.push({
			tipo: 'CONSULTA_DE_CREDITO',
			titulo: texto.titulo,
			descricao,
			destinatarios: [linha.correspondenteId],
		})
	return avisos
}

/**
 * O sinal da rotina diária (autor `SISTEMA`): o processo não se move há `dias`. Vai para quem
 * movimenta a Caixa, o correspondente; ausente ou inativo, os Gerentes.
 */
const processoParado: Regra = async (evento, _autor, tx) => {
	const { desde, dias } = evento.dados as { desde: string; dias: number }
	const [linha] = await tx
		.select({ etapa: processoCaixa.etapa, correspondenteId: negociacao.correspondenteId })
		.from(processoCaixa)
		.innerJoin(negociacao, eq(negociacao.id, processoCaixa.negociacaoId))
		.where(eq(processoCaixa.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'PROCESSO_PARADO',
		titulo: `Processo parado há ${dias} dias`,
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · ${etapaDoProcesso(linha.etapa)} desde ${diaEMes(new Date(desde))}`,
		destinatarios: await responsavelOuGerentes(linha.correspondenteId, tx),
	}
}

/** O sinal da rotina diária: ninguém da equipe registrou nada sobre o cliente há `dias`. Vai ao corretor. */
const clienteSemContato: Regra = async (evento, _autor, tx) => {
	const { desde, dias } = evento.dados as { desde: string; dias: number }
	const [linha] = await tx
		.select({ corretorId: cliente.corretorId })
		.from(cliente)
		.where(eq(cliente.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'CLIENTE_SEM_CONTATO',
		titulo: `Cliente sem contato há ${dias} dias`,
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · último registro em ${diaEMes(new Date(desde))}`,
		destinatarios: await responsavelOuGerentes(linha.corretorId, tx),
	}
}

/**
 * O follow-up mensal que venceu (task 71), pela rotina das 8 h (autor `SISTEMA`). Vai ao corretor que o
 * aviso decidiu e gravou (`corretorId`, a regra da decisão 4); sem ele, ou inativo, aos Gerentes. Leva à
 * lista de follow-ups (`follow_up` em `caminhoNoHub`), onde se registra o contato — não ao cliente, que o
 * corretor de origem pode não ter na carteira.
 */
const followUpDoDia: Regra = async (evento, _autor, tx) => {
	const { proximoContatoEm, motivo, corretorId, atrasado } = evento.dados as {
		proximoContatoEm: string
		motivo: string
		corretorId: string | null
		atrasado: boolean
	}
	return {
		tipo: 'FOLLOW_UP',
		titulo: atrasado
			? `Follow-up atrasado desde ${diaEMes(new Date(`${proximoContatoEm}T12:00:00-03:00`))}`
			: 'Follow-up de hoje',
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · ${motivoDoFollowUp(motivo)} · fale com o cliente`,
		destinatarios: await responsavelOuGerentes(corretorId, tx),
	}
}

export interface AvisadoDaCorrecao {
	id: string
	papel: PapelInterno
}

/**
 * Quem recebe o aviso da correção a pedido do titular (P.O., 5.2): o correspondente **e** o corretor
 * da negociação ativa, os que estiverem ativos; sem correspondente na negociação, o da pré-análise aberta, e
 * sem negociação, só ele (task 106.5, `corretorId` nulo). Nenhum disponível, vai aos
 * Gerentes. Quem corrigiu não é avisado da própria ação — sai da lista aqui, e não só na derivação,
 * porque o usecase grava no histórico do pedido quem foi avisado de fato.
 *
 * Mora aqui, e não na regra, porque o usecase precisa da lista **antes** de gravar o histórico; a
 * regra só lê de `dados` o que ele decidiu.
 */
export async function avisadosDaCorrecao(
	negociacao: { correspondenteId: string | null; corretorId: string | null },
	autorId: string,
	tx: Transaction,
): Promise<AvisadoDaCorrecao[]> {
	/** O correspondente antes do corretor: é a ordem em que a A16 escreve quem foi avisado. */
	const candidatos = [negociacao.correspondenteId, negociacao.corretorId].filter(
		(id): id is string => id !== null && id !== autorId,
	)
	/** O papel vem do cadastro, na mesma consulta — não é afirmado aqui. */
	const lidos = candidatos.length
		? await tx
				.select({ id: usuario.id, papel: usuario.papel })
				.from(usuario)
				.where(and(inArray(usuario.id, candidatos), eq(usuario.ativo, true)))
		: []
	const daNegociacao = candidatos.flatMap(id => lidos.filter(l => l.id === id))
	const comPapelDeHoje = (l: { id: string; papel: string }) => ({
		id: l.id,
		papel: (papelVigente(l.papel) ?? l.papel) as PapelInterno,
	})
	if (daNegociacao.length > 0) return daNegociacao.map(comPapelDeHoje)

	const gerentes = await tx
		.select({ id: usuario.id, papel: usuario.papel })
		.from(usuario)
		.where(and(inArray(usuario.papel, [...GERENTE_NO_BANCO]), eq(usuario.ativo, true)))
	return gerentes.filter(a => a.id !== autorId).map(comPapelDeHoje)
}

/**
 * A correção a pedido do titular com processo ativo: quem está na negociação precisa atualizar na
 * Caixa o que já mandou. Diz quais campos, não os valores — abre o cliente para ver. Os
 * destinatários o usecase já resolveu (`avisadosDaCorrecao`) e gravou em `dados`; lista vazia,
 * ninguém é avisado.
 */
const avisoDeCorrecao: Regra = async (evento, _autor, tx) => {
	const dados = evento.dados as { campos: string[]; avisados: string[]; noCadastro?: string[] }
	const { avisados } = dados
	/** A cópia do contato no lead (review da #194) não vai à Caixa: o aviso diz só o que mudou no cadastro. */
	const campos = dados.noCadastro ?? dados.campos
	if (avisados.length === 0 || campos.length === 0) return null
	return {
		tipo: 'AVISO_LGPD',
		titulo: 'Dados do cliente corrigidos',
		descricao: `${await nomeDoCliente(evento.clienteId, tx)}: ${listarCampos(campos)} corrigidos a pedido do titular. Atualize no banco se já foram enviados.`,
		destinatarios: avisados,
		alvo: evento.clienteId ? { entidade: 'cliente', entidadeId: evento.clienteId } : undefined,
	}
}

/**
 * O resultado da consulta de crédito avisa o corretor do cliente — que é o responsável pelo lead.
 *
 * - Bloqueio que chegou pelo app ou pela rotina avisa: o lead nasceu sem ninguém ver.
 * - Consulta que tinha ficado sem resposta e foi resolvida pela rotina avisa, liberada ou não.
 * - No Hub (autor `USUARIO`), não: quem cadastrou está vendo o desfecho na tela.
 *
 * O corretor vê só o desfecho — nada do bureau entra no texto. Cliente do app sem corretor, ou
 * com ele inativo, passa o aviso aos Gerentes, como toda regra daqui.
 */
const resultadoDeCredito: Regra = async (evento, autor, tx) => {
	const { resultado, reconsulta, aplicado } = evento.dados as {
		resultado: string
		reconsulta: boolean
		aplicado: boolean
	}
	if (!aplicado || autor.tipo === 'USUARIO' || !evento.clienteId) return null
	if (resultado === 'LIBERADO' && !reconsulta) return null

	const [linha] = await tx
		.select({ corretorId: cliente.corretorId })
		.from(cliente)
		.where(eq(cliente.id, evento.clienteId))
	if (!linha) return null

	const nome = await nomeDoCliente(evento.clienteId, tx)
	const destinatarios = await responsavelOuGerentes(linha.corretorId, tx)
	if (resultado === 'BLOQUEADO') {
		return {
			tipo: 'CONSULTA_DE_CREDITO',
			titulo: 'Cliente bloqueado na consulta de crédito',
			descricao: `${nome} · lead aberto para você`,
			destinatarios,
		}
	}
	return {
		tipo: 'CONSULTA_DE_CREDITO',
		titulo: 'Consulta de crédito liberada',
		descricao: `${nome} · a análise pendente saiu, e o cliente pode seguir`,
		destinatarios,
	}
}

/**
 * O Gerente enviou um lead ao corretor (task 63) ou a outra gerente (task 118): 5 minutos para aceitar, e o aviso
 * diz até que horas. Vai só a quem recebe o envio, que o `EnviarLead` conferiu ativo com a linha travada; não cai nos
 * Gerentes (quem enviou foi um deles). O nome é o do cliente ou, no lead da captura, o que a pessoa deixou.
 */
const leadEnviado: Regra = async (evento, _autor, tx) => {
	const { corretorId, expiraEm } = evento.dados as { corretorId: string; expiraEm: string }
	const [linha] = await tx.select({ nome: lead.nome }).from(lead).where(eq(lead.id, evento.entidadeId))
	if (!linha) return null
	const nome = evento.clienteId ? await nomeDoCliente(evento.clienteId, tx) : (linha.nome ?? CLIENTE_SEM_NOME)
	// a outra gerente (task 118) aceita no modo corretor: o link do aviso leva à A02 dela, que não aceita
	const [destino] = await tx.select({ papel: usuario.papel }).from(usuario).where(eq(usuario.id, corretorId))
	const ondeAceita =
		destino && papelVigente(destino.papel) === Papel.GERENTE ? ' · aceite no modo corretor' : ''
	return {
		tipo: 'LEAD_ENVIADO',
		titulo: 'Lead enviado a você · aceite em 5 minutos',
		descricao: `${nome} · aceite em até 5 minutos, até ${hora(new Date(expiraEm))}${ondeAceita}`,
		destinatarios: [corretorId],
	}
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** O nome de quem o lead é: o do cliente, ou o que a pessoa deixou na captura. */
async function nomeDoLead(evento: EventoPendente, tx: Transaction): Promise<string | null> {
	const [linha] = await tx.select({ nome: lead.nome }).from(lead).where(eq(lead.id, evento.entidadeId))
	if (!linha) return null
	return evento.clienteId ? nomeDoCliente(evento.clienteId, tx) : (linha.nome ?? CLIENTE_SEM_NOME)
}

/** "1 h", "3 h", "90 min": os prazos da distribuição como a pessoa lê. */
function duracao(minutos: number): string {
	return minutos % 60 === 0 ? `${minutos / 60} h` : `${minutos} min`
}

/**
 * A distribuição automática mandou o lead (08/12/2026): o aviso do envio da gerente (`LEAD_ENVIADO`), com o prazo da distribuição
 * no texto (os minutos vêm das regras, não do código).
 */
const leadEnviadoPelaDistribuicao: Regra = async (evento, _autor, tx) => {
	const { corretorId, expiraEm, prazoMinutos } = evento.dados as {
		corretorId: string
		expiraEm: string
		prazoMinutos: number
	}
	const nome = await nomeDoLead(evento, tx)
	if (nome === null) return null
	const [destino] = await tx.select({ papel: usuario.papel }).from(usuario).where(eq(usuario.id, corretorId))
	const ondeAceita =
		destino && papelVigente(destino.papel) === Papel.GERENTE ? ' · aceite no modo corretor' : ''
	return {
		tipo: 'LEAD_ENVIADO',
		titulo: `Lead da distribuição automática · aceite em ${prazoMinutos} minutos`,
		descricao: `${nome} · aceite em até ${prazoMinutos} minutos, até ${hora(new Date(expiraEm))}${ondeAceita}`,
		destinatarios: [corretorId],
	}
}

/**
 * Ninguém aceitou na distribuição, ou não havia ninguém disponível (sem nenhuma tentativa): o lead volta às gerentes,
 * que mandam à mão.
 */
const leadDevolvido: Regra = async (evento, _autor, tx) => {
	const { tentativas } = evento.dados as { tentativas: number }
	const nome = await nomeDoLead(evento, tx)
	if (nome === null) return null
	return tentativas === 0
		? {
				tipo: 'LEAD_DEVOLVIDO',
				titulo: 'Lead voltou para você · ninguém disponível',
				descricao: `${nome} · nenhum corretor estava recebendo leads; envie a quem quiser`,
				destinatarios: await gerentesAtivos(tx),
			}
		: {
				tipo: 'LEAD_DEVOLVIDO',
				titulo: 'Lead voltou para você · ninguém aceitou',
				descricao: `${nome} · ${plural(tentativas, 'corretor tentado', 'corretores tentados')}; envie a quem quiser`,
				destinatarios: await gerentesAtivos(tx),
			}
}

/**
 * O corretor perdeu envios seguidos sem responder e saiu da distribuição (plano de 21/12): o aviso diz por quê e como
 * voltar. O alvo é o evento (`usuario`, ele mesmo); o link leva à lista de leads (`caminhoNoHub`).
 */
const distribuicaoPausada: Regra = async evento => {
	const { perdidos } = evento.dados as { perdidos: number }
	return {
		tipo: 'DISTRIBUICAO_PAUSADA',
		titulo: 'Você saiu da distribuição de leads',
		descricao: `${plural(perdidos, 'lead ficou', 'leads seguidos ficaram')} sem resposta. Volte pelo selo da barra, ou amanhã na abertura você volta sozinho`,
		destinatarios: [evento.entidadeId],
	}
}

/**
 * A Duda passou uma conversa do Direct para a equipe (task 130.5, decisão do Gabriel em 27/12): todas as gerentes. Sem o
 * nome e sem o motivo, que são da pessoa e ficam só na conversa: a notificação sobrevive à eliminação dela.
 */
const conversaParaAEquipe: Regra = async (evento, _autor, tx) => {
	if (!(evento.dados as { passagem?: unknown }).passagem) return null
	return {
		tipo: 'CONVERSA_PARA_A_EQUIPE',
		titulo: 'Alguém espera resposta no Direct',
		descricao: 'A Duda passou a conversa para a equipe. Veja quem é na aba Duda e responda no Instagram',
		destinatarios: await gerentesAtivos(tx),
	}
}

/** A cobrança do primeiro contato, ao corretor que aceitou o lead da distribuição. */
const primeiroContatoCobrado: Regra = async (evento, _autor, tx) => {
	const { corretorId, minutos } = evento.dados as { corretorId: string; minutos: number }
	const nome = await nomeDoLead(evento, tx)
	if (nome === null) return null
	return {
		tipo: 'LEAD_SEM_CONTATO',
		titulo: 'Registre o primeiro contato',
		descricao: `${nome} · você aceitou há ${duracao(minutos)} (no horário) e o contato ainda não foi registrado`,
		destinatarios: [corretorId],
	}
}

/** O aviso às gerentes: o lead aceito segue sem contato, e ela decide se passa a outro. */
const gerenteAvisadaSemContato: Regra = async (evento, _autor, tx) => {
	const { corretorNome, minutos } = evento.dados as { corretorNome: string; minutos: number }
	const nome = await nomeDoLead(evento, tx)
	if (nome === null) return null
	return {
		tipo: 'LEAD_SEM_CONTATO',
		titulo: 'Lead aceito sem contato',
		descricao: `${nome} · ${corretorNome} aceitou há ${duracao(minutos)} (no horário) e não registrou o contato; passe a outro se precisar`,
		destinatarios: await gerentesAtivos(tx),
	}
}

/**
 * Task 98: quem recebe a carteira ou os processos de outra pessoa é avisado. A carteira do corretor vai pelo
 * `CARTEIRA_RECEBIDA` e leva à carteira dele (a B04); os processos do correspondente, pelo
 * `PROCESSO_ATRIBUIDO`, à fila dele (a A07). O alvo é o próprio destinatário (`usuario`), e o site e o
 * e-mail escolhem a tela pelo papel de quem lê. Destino inativo não acontece (a API recusa) e, se
 * acontecer, a derivação o tira; o Gerente que passou é o autor e também sai.
 */
function avisoDeCarteira(
	destinoId: string,
	origemNome: string,
	movidos: { clientes: number; leads: number } | null,
): Aviso {
	/** O número é o do que mudou de mãos: a carteira só com leads da captura passa a regra da vazia (#264). */
	const partes = movidos
		? [
				movidos.clientes > 0 ? plural(movidos.clientes, 'cliente', 'clientes') : null,
				movidos.leads > 0 ? plural(movidos.leads, 'lead', 'leads') : null,
			].filter(Boolean)
		: []
	return {
		tipo: 'CARTEIRA_RECEBIDA',
		titulo: 'Carteira recebida',
		descricao:
			partes.length === 0
				? `A carteira de ${origemNome} passou para você`
				: `A carteira de ${origemNome} passou para você: ${partes.join(' e ')}`,
		destinatarios: [destinoId],
		alvo: { entidade: 'usuario', entidadeId: destinoId },
	}
}

function avisoDeProcessos(destinoId: string, origemNome: string | null, quantos: number): Aviso | null {
	if (quantos === 0) return null
	return {
		tipo: 'PROCESSO_ATRIBUIDO',
		titulo: 'Processos recebidos',
		descricao: `${plural(quantos, 'processo passou', 'processos passaram')} ${origemNome ? `de ${origemNome} ` : ''}para você`,
		destinatarios: [destinoId],
		alvo: { entidade: 'usuario', entidadeId: destinoId },
	}
}

const carteiraRecebida: Regra = async evento => {
	const { destinoId, origemNome, clientes, leads } = evento.dados as {
		destinoId: string
		origemNome: string
		clientes: number
		leads?: number
	}
	return avisoDeCarteira(destinoId, origemNome, { clientes, leads: leads ?? 0 })
}

/** Pela linha da equipe (com a origem) ou pela lista; o destino é a entidade do evento. */
const processosRecebidos: Regra = async evento => {
	const { processoIds, origemNome } = evento.dados as { processoIds: string[]; origemNome?: string }
	return avisoDeProcessos(evento.entidadeId, origemNome ?? null, processoIds.length)
}

/**
 * A desativação também passa a carteira ou os processos (#141, item 43): quem recebe é avisado do mesmo
 * jeito. O evento não traz a contagem da carteira (ela fica no `transferir_carteira`, que aqui não se grava).
 */
const saidaComDestino: Regra = async (evento, _autor, tx) => {
	const { ativo, destinoId, processoIds } = evento.dados as {
		ativo: boolean
		destinoId?: string
		processoIds?: string[]
	}
	if (ativo || !destinoId) return null
	const [quemSaiu] = await tx
		.select({ nome: usuario.nome, papel: usuario.papel })
		.from(usuario)
		.where(eq(usuario.id, evento.entidadeId))
	if (!quemSaiu) return null
	if (quemSaiu.papel === Papel.CORRESPONDENTE)
		return avisoDeProcessos(destinoId, quemSaiu.nome, processoIds?.length ?? 0)
	return avisoDeCarteira(destinoId, quemSaiu.nome, null)
}

/** A troca da pré-análise como a trilha grava (`TROCA_DA_PRE_ANALISE` em `shared/auditoria/acoes.ts`). */
interface TrocaDaPreAnaliseNaTrilha {
	correspondenteAntes: string | null
	correspondenteDepois: string | null
	ficouOrfa?: true
}

/** O aviso aos Gerentes da pré-análise que ficou sem correspondente (E-3b): eles atribuem na ficha do cliente. */
async function avisoDaOrfa(clientes: readonly string[], tx: Transaction): Promise<Aviso | null> {
	const [primeiro] = clientes
	if (!primeiro) return null
	const nomes = await Promise.all(clientes.map(id => nomeDoCliente(id, tx)))
	return {
		tipo: 'SOLICITACAO_ADMINISTRATIVA',
		titulo: 'Pré-análise sem correspondente',
		descricao:
			clientes.length === 1
				? `Pré-análise de ${nomes[0]} sem correspondente: atribua na ficha do cliente.`
				: `${clientes.length} pré-análises sem correspondente (${nomes.join(', ')}): atribua na ficha de cada cliente.`,
		destinatarios: await gerentesAtivos(tx),
		alvo: { entidade: 'cliente', entidadeId: primeiro },
		incluiAutor: true,
	}
}

/**
 * Os avisos da pré-análise que a ação reavaliou ou atribuiu (task 106.5, E-10, E-3b), lidos da troca nos `dados`:
 *
 * - **troca** (o acesso passou a um correspondente que não o tinha, inclusive a reabertura com o mesmo e a atribuição
 *   do Gerente, C-E19): avisa o novo, e o aviso abre o documento do onboarding que espera há mais tempo (a C03). Sem
 *   documento aguardando, a pré-análise não estaria aberta: nada a avisar;
 * - **órfã nova** (`ficouOrfa`, gravado só pela chamada que a deixou sem correspondente): avisa os Gerentes, que
 *   atribuem na ficha do cliente;
 * - o resto (a repetição sem `preAnalise`, a reavaliação sem troca, o encerramento, a órfã que segue órfã): nada.
 */
async function avisosDaPreAnalise(evento: EventoPendente, tx: Transaction): Promise<Aviso[]> {
	const troca = (evento.dados as { preAnalise?: TrocaDaPreAnaliseNaTrilha }).preAnalise
	if (!troca || !evento.clienteId) return []
	if (troca.ficouOrfa) {
		const aviso = await avisoDaOrfa([evento.clienteId], tx)
		return aviso ? [aviso] : []
	}
	const novo = troca.correspondenteDepois
	if (novo === null || novo === troca.correspondenteAntes) return []
	const [aguardando] = await tx
		.select({ id: documento.id })
		.from(documento)
		.where(
			and(
				eq(documento.clienteId, evento.clienteId),
				isNull(documento.negociacaoId),
				eq(documento.origem, 'APP'),
				eq(documento.situacao, 'AGUARDANDO_REVISAO'),
			),
		)
		.orderBy(asc(documento.createdAt), asc(documento.id))
		.limit(1)
	if (!aguardando) return []
	return [
		{
			tipo: 'DOCUMENTO_PARA_REVISAR',
			titulo: 'Pré-análise para você',
			descricao: `${await nomeDoCliente(evento.clienteId, tx)} mandou os documentos pelo app: analise antes da negociação`,
			destinatarios: [novo],
			alvo: { entidade: 'documento', entidadeId: aguardando.id },
		},
	]
}

/**
 * A regra da ação mais os avisos da pré-análise que ela reavaliou. A da ação vem primeiro: a derivação dá a cada
 * pessoa só o primeiro aviso do evento, e o reenvio que reabre com o mesmo correspondente chega a ele uma vez, pelo
 * documento reenviado (C-E15).
 */
const comAvisosDaPreAnalise =
	(daAcao?: Regra): Regra =>
	async (evento, autor, tx) => {
		const primeiro = daAcao ? await daAcao(evento, autor, tx) : null
		const antes: readonly Aviso[] = primeiro === null ? [] : 'tipo' in primeiro ? [primeiro] : primeiro
		return [...antes, ...(await avisosDaPreAnalise(evento, tx))]
	}

/**
 * A saída do correspondente (desativado ou sem o papel, E-11) deixa as pré-análises abertas dele sem correspondente:
 * os Gerentes são avisados num aviso só, com alvo no primeiro cliente, porque a derivação dá a cada pessoa um aviso
 * por evento. Junto do aviso da própria ação (a carteira ou os processos que passaram), quando houver.
 */
const comAvisoDasOrfas =
	(daAcao?: Regra): Regra =>
	async (evento, autor, tx) => {
		const primeiro = daAcao ? await daAcao(evento, autor, tx) : null
		const antes: readonly Aviso[] = primeiro === null ? [] : 'tipo' in primeiro ? [primeiro] : primeiro
		const { preAnalisesOrfas } = evento.dados as { preAnalisesOrfas?: string[] }
		const orfas = await avisoDaOrfa(preAnalisesOrfas ?? [], tx)
		return orfas ? [...antes, orfas] : antes
	}

/**
 * As ações que avisam alguém, pelo `name` do usecase. Ação fora deste mapa não notifica. Os dois
 * sinais das rotinas periódicas (parte 3) entram pelo mesmo caminho.
 */
/**
 * O que a gerente faz no lugar do corretor ou do correspondente (pedido da Jhulyenne, 21/12), como o aviso conta:
 * "<nome> <rótulo>". As ações de pedir URL de envio (`iniciar_*`) não entram: o registro que as segue é que avisa. O
 * retorno do banco conta qual foi (revisão da #441: a inconformidade chegava como "registrou a conformidade").
 */
const FEITO_NO_LUGAR: Partial<Record<AcaoAuditada, string | ((dados: Record<string, unknown>) => string)>> = {
	abrir_processo_caixa: 'abriu o processo de financiamento',
	liberar_formulario: 'liberou o formulário para assinatura',
	refazer_simulacao: 'refez a simulação',
	registrar_simulacao: 'registrou uma simulação',
	registrar_envio_a_caixa: 'registrou o envio ao banco',
	registrar_protocolo_do_envio: 'registrou o protocolo do envio ao banco',
	avancar_etapa_bancaria: 'avançou a etapa bancária',
	registrar_retorno: dados =>
		dados.tipoRetorno === 'INCONFORMIDADE'
			? 'registrou que o processo não está em conformidade'
			: 'registrou a conformidade',
	resolver_pendencia: 'marcou a correção como feita',
	registrar_aceite_da_simulacao: 'registrou o aceite da simulação',
	registrar_entrevista_da_renda_informal: 'registrou a entrevista da renda informal',
	registrar_assinado_recebido: 'registrou o formulário assinado',
	registrar_contrato_assinado: 'registrou o contrato assinado',
	aprovar_documento: 'aprovou um documento',
	devolver_documento: 'devolveu um documento',
	abrir_lead: 'abriu o lead',
	registrar_contato: 'registrou o contato do lead',
	encerrar_sem_possibilidade: 'encerrou o lead sem possibilidade',
	liberar_continuacao: 'liberou a continuação do lead',
}

/** O corretor e o correspondente do caso: os dois que a gerente substitui. Nulo quem o caso não tem. */
export interface EnvolvidosDoCaso {
	corretor: string | null
	correspondente: string | null
}

/** Onde o caso está: a entidade do evento (ou da tela) e o cliente. */
export interface OndeEstaOCaso {
	entidade: string
	entidadeId: string
	clienteId: string | null
}

const NINGUEM: EnvolvidosDoCaso = { corretor: null, correspondente: null }

/** O corretor e o correspondente do caso, pela entidade: os dois que a gerente substituiu. */
async function envolvidosDoCaso(onde: OndeEstaOCaso, tx: Transaction): Promise<EnvolvidosDoCaso> {
	const daNegociacao = async (condicao: SQL | undefined): Promise<EnvolvidosDoCaso | null> => {
		const [n] = await tx
			.select({ corretor: negociacao.corretorId, correspondente: negociacao.correspondenteId })
			.from(negociacao)
			.where(condicao)
			.limit(1)
		return n ?? null
	}
	const doCliente = async (clienteId: string | null): Promise<EnvolvidosDoCaso> => {
		if (!clienteId) return NINGUEM
		const viva = await daNegociacao(
			and(eq(negociacao.clienteId, clienteId), notInArray(negociacao.etapa, [...ETAPAS_ENCERRADAS])),
		)
		if (viva) return viva
		const [c] = await tx
			.select({ corretorId: cliente.corretorId })
			.from(cliente)
			.where(eq(cliente.id, clienteId))
		return { corretor: c?.corretorId ?? null, correspondente: null }
	}
	switch (onde.entidade) {
		case 'processo_caixa': {
			const [p] = await tx
				.select({ negociacaoId: processoCaixa.negociacaoId })
				.from(processoCaixa)
				.where(eq(processoCaixa.id, onde.entidadeId))
			return (p && (await daNegociacao(eq(negociacao.id, p.negociacaoId)))) || NINGUEM
		}
		case 'negociacao':
			return (await daNegociacao(eq(negociacao.id, onde.entidadeId))) ?? NINGUEM
		case 'documento': {
			const [d] = await tx
				.select({ negociacaoId: documento.negociacaoId, clienteId: documento.clienteId })
				.from(documento)
				.where(eq(documento.id, onde.entidadeId))
			return d?.negociacaoId
				? ((await daNegociacao(eq(negociacao.id, d.negociacaoId))) ?? NINGUEM)
				: doCliente(d?.clienteId ?? null)
		}
		case 'lead': {
			const [l] = await tx
				.select({ responsavelId: lead.responsavelId, clienteId: lead.clienteId })
				.from(lead)
				.where(eq(lead.id, onde.entidadeId))
			return l?.responsavelId
				? { corretor: l.responsavelId, correspondente: null }
				: doCliente(l?.clienteId ?? null)
		}
		default:
			return doCliente(onde.clienteId)
	}
}

/**
 * Quem o aviso da gerente alcança de fato, pelo papel no caso: os envolvidos ativos, menos ela (quem age não é
 * avisado). É a conta da derivação, e as telas a leem para dizer só quem é avisado (revisão da #441: o diálogo dizia
 * "o corretor e o correspondente" num processo sem correspondente).
 */
export async function avisadosPelaGerente(
	onde: OndeEstaOCaso,
	autorId: string,
	tx: Transaction,
): Promise<('CORRETOR' | 'CORRESPONDENTE')[]> {
	const envolvidos = await envolvidosDoCaso(onde, tx)
	const ids = [envolvidos.corretor, envolvidos.correspondente].filter(
		(id): id is string => id !== null && id !== autorId,
	)
	if (ids.length === 0) return []
	const ativos = new Set(
		(
			await tx
				.select({ id: usuario.id })
				.from(usuario)
				.where(and(inArray(usuario.id, ids), eq(usuario.ativo, true)))
		).map(u => u.id),
	)
	return [
		...(envolvidos.corretor && envolvidos.corretor !== autorId && ativos.has(envolvidos.corretor)
			? (['CORRETOR'] as const)
			: []),
		...(envolvidos.correspondente &&
		envolvidos.correspondente !== autorId &&
		ativos.has(envolvidos.correspondente)
			? (['CORRESPONDENTE'] as const)
			: []),
	]
}

const idsDos = (envolvidos: EnvolvidosDoCaso): string[] =>
	[envolvidos.corretor, envolvidos.correspondente].filter((id): id is string => id !== null)

/**
 * O aviso de que a gerente fez algo que era do corretor ou do correspondente do caso (pedido da Jhulyenne, 21/12):
 * uma ação no lugar deles (`FEITO_NO_LUGAR`) ou o "Avançar para…"/"Voltar para…" (`forcar_etapa`, com o motivo). Os
 * dois são avisados (decisão do Cauet). Vale só para a gerente no papel dela: no modo corretor ela age como
 * corretora da própria carteira. O processo que o forçar da negociação levou junto (`pelaNegociacao`) não avisa de
 * novo: o evento da negociação já avisa.
 *
 * Vem depois das regras da ação (`derivarNotificacoes`, revisão da #441): quem já recebe o aviso próprio da ação (a
 * inconformidade, o documento devolvido com o motivo) fica com ele, com o tipo, o texto e o destino de sempre; este
 * vai só a quem a ação não avisaria.
 */
export async function avisoDaGerente(
	evento: EventoPendente,
	autor: AutorDoEvento,
	tx: Transaction,
): Promise<Aviso | null> {
	if (autor.tipo !== 'USUARIO' || autor.noModoCorretor || papelVigente(autor.papel) !== Papel.GERENTE)
		return null
	const quem = autor.nome ?? 'A gerente'
	if (evento.acao === 'forcar_etapa') {
		const dados = evento.dados as {
			de: string
			para: string
			direcao: string
			motivo: string
			pelaNegociacao?: true
		}
		if (dados.pelaNegociacao) return null
		const destinatarios = idsDos(await envolvidosDoCaso(evento, tx))
		if (destinatarios.length === 0) return null
		const motivo = dados.motivo.length > 140 ? `${dados.motivo.slice(0, 139)}…` : dados.motivo
		return {
			tipo: 'ACAO_DA_GERENTE',
			titulo: dados.direcao === 'VOLTAR' ? `${quem} voltou uma etapa` : `${quem} avançou uma etapa`,
			descricao: `${await nomeDoCliente(evento.clienteId, tx)} · ${nomeDaEtapa(dados.de)} → ${nomeDaEtapa(dados.para)} · ${motivo}`,
			destinatarios,
		}
	}
	const rotulo = FEITO_NO_LUGAR[evento.acao as AcaoAuditada]
	if (!rotulo) return null
	// o processo que o "Avançar para…" da negociação abriu: o evento do forçar avisa, com o motivo
	if ((evento.dados as { peloForcar?: true }).peloForcar) return null
	const destinatarios = idsDos(await envolvidosDoCaso(evento, tx))
	if (destinatarios.length === 0) return null
	return {
		tipo: 'ACAO_DA_GERENTE',
		titulo: `${quem} ${typeof rotulo === 'function' ? rotulo(evento.dados as Record<string, unknown>) : rotulo}`,
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · feito pela gerente, no lugar do responsável`,
		destinatarios,
	}
}

export const REGRAS_POR_ACAO: Partial<Record<AcaoAuditada, Regra>> = {
	corrigir_dados_do_titular: avisoDeCorrecao,
	confirmar_anexo: documentoParaRevisar,
	// o reenvio avisa quem revisa; a reavaliação da pré-análise (task 106.5) avisa a troca e a órfã, depois
	confirmar_documento_do_onboarding: comAvisosDaPreAnalise(documentoParaRevisar),
	// as escritas que reavaliam a pré-análise (task 106.5, E-10): só a troca e a órfã nova avisam
	enviar_para_analise: comAvisosDaPreAnalise(),
	conferir_documento_da_pre_aprovacao: comAvisosDaPreAnalise(),
	devolver_documento_da_pre_aprovacao: comAvisosDaPreAnalise(),
	recusar_pre_aprovacao: comAvisosDaPreAnalise(),
	liberar_pre_aprovacao_recusada: comAvisosDaPreAnalise(),
	registrar_identidade: comAvisosDaPreAnalise(),
	// o envio da leva pelo app (task 31): avisa como o anexo do Hub
	confirmar_documento_da_leva: documentoParaRevisar,
	devolver_documento: documentoDevolvido,
	pedir_documento_personalizado: documentoPedido,
	// o anexo do personalizado confirma pelo `confirmar_anexo` de sempre, que já avisa o correspondente
	registrar_retorno: retornoDaCaixa,
	forcar_etapa: financeiroPeloForcar,
	resolver_pendencia: correcaoFeita,
	registrar_simulacao: simulacaoPronta,
	liberar_formulario: formularioLiberado,
	registrar_assinado_recebido: assinadoPeloCorretor,
	registrar_analise_de_credito: analiseDeCredito,
	registrar_interesse: interesseNovo,
	abrir_solicitacao: solicitacaoAdministrativa,
	avisar_desistencia: desistenciaAvisada,
	manter_venda: vendaMantida,
	cancelar_negociacao: negociacaoCancelada,
	sinalizar_documentacao_anexada: comAvisosDaPreAnalise(processoAtribuido),
	sinalizar_processo_parado: processoParado,
	sinalizar_cliente_sem_contato: clienteSemContato,
	avisar_follow_up_do_dia: followUpDoDia,
	aplicar_resultado_de_credito: resultadoDeCredito,
	enviar_lead: leadEnviado,
	enviar_lead_pela_distribuicao: leadEnviadoPelaDistribuicao,
	devolver_lead_a_gerente: leadDevolvido,
	responder: conversaParaAEquipe,
	cobrar_primeiro_contato: primeiroContatoCobrado,
	avisar_gerente_sem_contato: gerenteAvisadaSemContato,
	pausar_por_falta_de_resposta: distribuicaoPausada,
	transferir_carteira: carteiraRecebida,
	redistribuir_processos: processosRecebidos,
	desativar_usuario: comAvisoDasOrfas(saidaComDestino),
	// quem deixa de ser correspondente deixa as pré-análises dele órfãs (task 106.5, E-11)
	editar_permissoes: comAvisoDasOrfas(),
	// o Gerente dá a órfã a um correspondente (task 106.5, E-3b, C-E19): avisa o escolhido, como a troca
	atribuir_pre_analise: comAvisosDaPreAnalise(),
}
