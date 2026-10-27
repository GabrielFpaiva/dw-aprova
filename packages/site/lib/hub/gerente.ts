import { papelLegivel } from '../papeis'
import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * Task 59: as leituras do Gerente pelo caminho antigo. A Vercel costuma publicar antes de o Render
 * subir a API, e a API de antes só tem `/hub/dono/*`; a nova serve os dois (apelido de um deploy).
 * A troca para `/hub/gerente/*` vai na PR que tira os apelidos da API.
 */
export const CAMINHOS_DO_GERENTE = {
	visaoGeral: '/hub/dono/visao-geral',
	leads: '/hub/dono/leads',
} as const

/**
 * O filtro "Gerente" da A12 como as duas APIs entendem (task 59): a de antes recusa `GERENTE` com 400,
 * a nova lê `DONO` como o mesmo filtro. Sai junto de `CAMINHOS_DO_GERENTE`.
 */
export function papelDoFiltroNaApi<P extends string>(perfil: P | null): P | 'DONO' | null {
	return perfil === 'GERENTE' ? 'DONO' : perfil
}

/** O pedido do titular fica urgente a 3 dias do prazo — o mesmo corte da visão geral do Gerente. */
const URGENTE_EM_DIAS = 3

/** O prazo de um pedido do titular como a A15 e a visão geral do Gerente escrevem. */
export function prazoDoPedido(p: { diasRestantes: number | null; pausado: boolean }): {
	prazo: string
	tomDoPrazo?: 'urgente' | 'pausado'
} {
	if (p.pausado) return { prazo: 'pausado', tomDoPrazo: 'pausado' }
	if (p.diasRestantes === null) return { prazo: '—' }
	if (p.diasRestantes < 0) return { prazo: 'vencido', tomDoPrazo: 'urgente' }
	const texto = `${p.diasRestantes} d`
	return p.diasRestantes <= URGENTE_EM_DIAS ? { prazo: texto, tomDoPrazo: 'urgente' } : { prazo: texto }
}

/** "6 pedidos esperam por você": liberações, avisos de desistência e pedidos do titular somados. */
export function subtituloDaVisaoGeral(esperando: number): string {
	if (esperando === 0) return 'Nada espera por você'
	return esperando === 1 ? '1 pedido espera por você' : `${esperando} pedidos esperam por você`
}

interface PessoaDaEquipe {
	id: string
	nome: string
	papel: string
	situacao: string
	carga: number | null
}

/** Ativo para a API é quem trabalha: sobrecarregado também recebe carteira. */
const ATIVO = ['ATIVO', 'SOBRECARREGADO']

/**
 * Para quem vai o trabalho de quem sai (A11, D03.1): a carteira do corretor vai a outro corretor
 * ativo, e os processos do correspondente a outro correspondente ativo (anexo B, item 43). A carteira
 * da gerente (task 118) também vai a corretor ativo, nunca a outra gerente. Sempre sem ele mesmo.
 * A API confere de novo e recusa com `DESTINO_INVALIDO`.
 */
export function destinosDaCarteira(
	pessoas: PessoaDaEquipe[],
	alvoId: string,
): { valor: string; rotulo: string }[] {
	const alvo = pessoas.find(p => p.id === alvoId)?.papel
	const papel = alvo === 'CORRESPONDENTE' ? 'CORRESPONDENTE' : 'CORRETOR'
	return pessoas
		.filter(p => p.papel === papel && ATIVO.includes(p.situacao) && p.id !== alvoId)
		.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
		.map(p => ({ valor: p.id, rotulo: p.nome }))
}

/** A leitura dos corretores, como o conectado a vê: só o que `destinosDaOrigem` precisa dela. */
export type LeituraDosCorretores =
	| { estado: 'carregando' }
	| { estado: 'erro'; erro: unknown }
	| { estado: 'pronta'; pessoas: PessoaDaEquipe[] }

/** Os destinos do diálogo de quem sai, e o que dizer enquanto não há lista. */
export type DestinosDaOrigem =
	| { estado: 'pronto'; destinos: { valor: string; rotulo: string }[] }
	| { estado: 'carregando'; destinos: [] }
	| { estado: 'erro'; destinos: []; erro: unknown }

/**
 * O texto do diálogo quando a leitura dos corretores falha (task 118). A tela atrás carregou, então o
 * texto de tela inteira ("carregar esta tela", com "Tentar de novo") não serve: a saída é voltar e abrir
 * de novo. `motivoDaFalha` não separa a falta de rede, então o texto é um só.
 */
export const FALHA_DOS_CORRETORES = 'Não foi possível carregar os corretores. Volte e abra de novo.'

/** A carteira da gerente vai a corretor: o destino é de outro papel, e a aba aberta pode não o trazer. */
export function origemPedeOsCorretores(origem: { papel: string } | null): boolean {
	return origem?.papel === 'GERENTE'
}

/**
 * O universo dos destinos (task 118): corretor e correspondente têm destino do mesmo papel, que a lista
 * da aba aberta traz. A gerente passa a carteira a corretor, e a aba Administradores só traz gerentes:
 * os destinos dela vêm da leitura dos corretores, independente da aba.
 */
export function destinosDaOrigem(
	origem: { id: string; papel: string },
	daAba: PessoaDaEquipe[],
	corretores: LeituraDosCorretores,
): DestinosDaOrigem {
	if (!origemPedeOsCorretores(origem))
		return { estado: 'pronto', destinos: destinosDaCarteira(daAba, origem.id) }
	if (corretores.estado === 'carregando') return { estado: 'carregando', destinos: [] }
	if (corretores.estado === 'erro') return { estado: 'erro', destinos: [], erro: corretores.erro }
	return { estado: 'pronto', destinos: destinosDaCarteira(corretores.pessoas, origem.id) }
}

/**
 * Precisa de destino o corretor e a gerente com cliente na carteira (task 118) e o correspondente com
 * processo aberto; os outros desativam com uma confirmação.
 */
export function exigeDestino(p: PessoaDaEquipe): boolean {
	return (
		(p.papel === 'CORRETOR' || p.papel === 'GERENTE' || p.papel === 'CORRESPONDENTE') && (p.carga ?? 0) > 0
	)
}

/**
 * A recusa da API que pede o destino da carteira. A tela abre o diálogo pela carga que conhece (os
 * clientes); a API exige destino pela carteira inteira (negociações, interesses e visitas também).
 * Quando as duas divergem, é esta recusa que abre o diálogo — em vez de um aviso sem saída.
 */
export function pedeDestino(erro: unknown): boolean {
	return (
		erro instanceof ErroDaApi &&
		(erro.codigo === 'CARTEIRA_SEM_DESTINO' || erro.codigo === 'PROCESSOS_SEM_DESTINO')
	)
}

const GENERICA = 'Não foi possível concluir. Tente de novo.'

/**
 * O texto que a A11 mostra quando a API recusa desativar ou reativar alguém. `papel` é o de quem
 * sai: o destino é do mesmo papel, menos na gerente, que passa a carteira a corretor (task 118).
 */
export function mensagemDoErroDaEquipe(erro: unknown, destino?: string, papel = 'CORRETOR'): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	const quem = papel === 'CORRESPONDENTE' ? 'correspondente' : 'corretor'
	switch (erro.codigo) {
		case 'CARTEIRA_SEM_DESTINO':
			return 'Escolha quem recebe a carteira antes de desativar.'
		case 'PROCESSOS_SEM_DESTINO':
			return 'Escolha quem recebe os processos antes de desativar.'
		case 'DESTINO_INVALIDO':
			return `${destino ?? `O ${quem} escolhido`} não é mais ${quem} ativo. Escolha outro ${quem}.`
		case 'ULTIMO_GERENTE':
		// O código da API de antes da 0048 (task 59), na janela em que o site sobe antes da API.
		case 'ULTIMO_DONO':
			return 'Este é o último Gerente ativo. Convide outro Gerente antes de desativá-lo.'
		case 'NAO_PODE_DESATIVAR_A_SI_MESMO':
			return 'Você não pode desativar o próprio acesso.'
		case 'PAPEL_SEM_USO':
			return 'Esta conta é de um papel que o Hub não usa mais e não pode ser reativada. Avise o suporte técnico.'
		default:
			return GENERICA
	}
}

const PASSE_A_CARTEIRA = 'Passe a carteira pelo "Redistribuir" da linha antes de trocar o papel.'
const PASSE_OS_PROCESSOS = 'Passe os processos pelo "Redistribuir" da linha antes de trocar o papel.'

/**
 * Task 25 (D03.6): o que impede a troca de papel, pela carga que a linha mostra. O corretor e a gerente
 * com carteira (task 118, D-7: ela não troca para nenhum papel) e o correspondente com processo aberto só
 * podem sair do papel depois de passar o que têm (a API recusa
 * com `CARTEIRA_NAO_VAZIA`/`PROCESSOS_NAO_VAZIOS`); como qualquer troca tira a pessoa do papel, o
 * diálogo abre com o botão desligado e diz o que fazer antes. `null`: pode trocar.
 */
export function quemSegueATrocaDePapel(p: {
	nome: string
	papel: string
	carga: number | null
}): string | null {
	const n = p.carga ?? 0
	if (n <= 0) return null
	if (p.papel === 'CORRETOR' || p.papel === 'GERENTE')
		return `${p.nome} tem ${n} ${n === 1 ? 'cliente' : 'clientes'} na carteira. ${PASSE_A_CARTEIRA}`
	if (p.papel === 'CORRESPONDENTE')
		return `${p.nome} tem ${n} ${n === 1 ? 'processo aberto' : 'processos abertos'}. ${PASSE_OS_PROCESSOS}`
	return null
}

/** O que muda com o papel escolhido (D03.6); nada antes de escolher. O papel vem do banco a cada requisição. */
export function textoDaTrocaDePapel(nome: string, papel: string): string | null {
	if (!papel) return null
	return `${nome} passa a usar o Hub como ${papelLegivel(papel)} já no próximo clique. A troca fica na auditoria.`
}

/** A recusa de `PATCH /equipe/:id/papel` (task 25). */
export function mensagemDoErroDaTrocaDePapel(erro: unknown, nome: string): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	switch (erro.codigo) {
		case 'ULTIMO_GERENTE':
			return 'A equipe precisa de pelo menos um Gerente. Troque o papel de outra pessoa para Gerente antes.'
		// a carteira da API conta mais que os clientes da linha: negociações, interesses e visitas
		case 'CARTEIRA_NAO_VAZIA':
			return `${nome} ainda tem carteira (clientes, negociações ou visitas). ${PASSE_A_CARTEIRA}`
		case 'PROCESSOS_NAO_VAZIOS':
			return `${nome} ainda tem processos abertos. ${PASSE_OS_PROCESSOS}`
		case 'USUARIO_NAO_ENCONTRADO':
			return `${nome} não está mais na equipe. Recarregue a página.`
		// review da #255: o diálogo velho; quem chama relê a D03 e fecha o diálogo
		case 'PAPEL_SEM_MUDANCA':
			return `${nome} já está com esse papel: outra pessoa trocou antes. A lista foi atualizada.`
		default:
			return GENERICA
	}
}

/** O aviso de quem trocou o próprio papel e saiu da D03 para a raiz do papel novo (spec da 25). */
export function avisoDoProprioPapel(papel: string): string {
	return `Agora você usa o Hub como ${papelLegivel(papel)}.`
}

/** O que `POST /equipe/:id/carteira` devolve em `movidos` (TransferirCarteiraOutputSchema, na API). */
export interface CarteiraMovida {
	clientes: number
	negociacoes: number
	interesses: number
	visitas: number
	leads: number
}

function contar(n: number, um: string, varios: string): string | null {
	return n > 0 ? `${n} ${n === 1 ? um : varios}` : null
}

function emLista(partes: string[]): string {
	return partes.length <= 1 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`
}

/**
 * O aviso depois de passar a carteira ou os processos pela linha (task 26): de quem, para quem e quanto.
 * A carteira conta o que a API moveu; a linha só conhecia os clientes.
 */
export function avisoDaRedistribuicao(
	origem: { nome: string; papel: string },
	destino: string,
	movidos: CarteiraMovida | number,
): string {
	if (typeof movidos === 'number')
		return `${movidos} ${movidos === 1 ? 'processo' : 'processos'} de ${origem.nome} ${movidos === 1 ? 'passou' : 'passaram'} para ${destino}.`
	const partes = [
		contar(movidos.clientes, 'cliente', 'clientes'),
		contar(movidos.negociacoes, 'negociação', 'negociações'),
		contar(movidos.interesses, 'interesse', 'interesses'),
		contar(movidos.visitas, 'visita', 'visitas'),
		contar(movidos.leads, 'lead', 'leads'),
	].filter((p): p is string => p !== null)
	if (partes.length === 0) return `A carteira de ${origem.nome} estava vazia: nada passou para ${destino}.`
	return `A carteira de ${origem.nome} passou para ${destino}: ${emLista(partes)}.`
}

/**
 * A recusa do "Redistribuir" que vem da tela velha: a origem já não tem o que passar (review da #256). A D03
 * relê e fecha o diálogo, com o texto por cima, em vez de deixar um botão que só falharia de novo.
 */
export function redistribuicaoEmTelaVelha(erro: unknown): boolean {
	return (
		erro instanceof ErroDaApi && (erro.codigo === 'SEM_PROCESSOS_ABERTOS' || erro.codigo === 'CARTEIRA_VAZIA')
	)
}

/** A recusa de `POST /equipe/:id/carteira` e de `POST /equipe/redistribuicao` pela linha (task 26). */
export function mensagemDoErroDaRedistribuicao(
	erro: unknown,
	origem: { nome: string; papel: string },
	destino?: string,
): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	const quem = origem.papel === 'CORRESPONDENTE' ? 'correspondente' : 'corretor'
	switch (erro.codigo) {
		case 'DESTINO_INVALIDO':
			return `${destino ?? `O ${quem} escolhido`} não é mais ${quem} ativo. Escolha outro ${quem}.`
		case 'ORIGEM_INVALIDA':
			return `${origem.nome} não é mais ${quem}. Recarregue a página.`
		// review da #256: a origem ficou vazia com o diálogo aberto (outra pessoa passou antes); a D03 relê
		case 'SEM_PROCESSOS_ABERTOS':
			return `Não há mais o que passar: ${origem.nome} não tem processos abertos. A lista foi atualizada.`
		case 'CARTEIRA_VAZIA':
			return `Não há mais o que passar: a carteira de ${origem.nome} já está vazia. A lista foi atualizada.`
		case 'USUARIO_NAO_ENCONTRADO':
			return 'Alguém da transferência não está mais na equipe. Recarregue a página.'
		// a lista é lida na transação; só um processo encerrado no mesmo instante cai aqui
		case 'PROCESSO_NAO_ENCONTRADO':
			return 'Um processo mudou enquanto você escolhia. Tente de novo.'
		default:
			return GENERICA
	}
}

/**
 * O texto que a D01 mostra quando a API recusa liberar ou recusar um pedido de acesso ao documento.
 * `relida`: a releitura da fila voltou; só então o texto diz que a lista foi atualizada.
 */
export function mensagemDoErroDaLiberacao(erro: unknown, relida = true): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	switch (erro.codigo) {
		case 'SOLICITACAO_JA_DECIDIDA':
			return 'Este pedido já foi decidido.'
		case 'SOLICITACAO_NAO_ENCONTRADA':
			return 'Este pedido não existe mais.'
		case 'NEGOCIACAO_NAO_ENCONTRADA':
			return 'A negociação deste pedido não existe mais.'
		case 'MOTIVO_OBRIGATORIO':
			return 'Escreva o motivo da recusa.'
		default:
			// B1, regra por status: qualquer outro 409 é o pedido ter mudado de estado por baixo da tela
			if (erro.status === 409)
				return `Este pedido mudou e não pode mais ser decidido. ${
					relida ? 'A lista foi atualizada.' : 'Atualize a página para ver a situação de agora.'
				}`
			return GENERICA
	}
}

/** O texto que a A10 mostra no diálogo quando a API recusa bloquear a unidade (anexo B, item 39). */
export function mensagemDoErroDoBloqueio(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	switch (erro.codigo) {
		// Só DISPONIVEL bloqueia: a unidade entrou em negociação ou foi bloqueada por outra aba.
		case 'TRANSICAO_DE_UNIDADE_INVALIDA':
			return 'A unidade mudou de estado e não está mais disponível. Atualize a página.'
		case 'UNIDADE_NAO_ENCONTRADA':
			return 'Esta unidade não existe mais.'
		case 'MOTIVO_DE_BLOQUEIO_OBRIGATORIO':
			return 'Escreva o motivo do bloqueio.'
		default:
			return GENERICA
	}
}

/** Os limites de `ConvidarUsuarioInputSchema` e do `EmailSchema`, na API. */
const MAXIMO_DO_NOME = 120
const MAXIMO_DO_EMAIL = 160

/**
 * Nome, e-mail com cara de e-mail e perfil, dentro dos limites da API: o que passa daqui e a API
 * recusa cairia na mensagem genérica. A API confere o e-mail de verdade. CRECI, WhatsApp e CPF do corretor
 * não são pedidos aqui: ele os informa ao aceitar o convite (alterações de 06/10).
 */
export function conviteCompleto(v: { nome: string; email: string; papel: string }): boolean {
	const nome = v.nome.trim()
	const email = v.email.trim()
	return (
		nome !== '' &&
		nome.length <= MAXIMO_DO_NOME &&
		email.length <= MAXIMO_DO_EMAIL &&
		/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
		v.papel !== ''
	)
}

/**
 * O link do convite na origem de onde o Gerente está. A API monta o link com a `HUB_URL` do Render, e sem
 * ela sai `localhost:3000` (08/10): o caminho e a query são dela, a origem é do site que abriu a tela.
 */
export function conviteNestaOrigem(link: string, origem: string): string {
	const url = new URL(link)
	return `${origem}${url.pathname}${url.search}`
}

/** O texto que a D03 mostra quando a API recusa convidar ou reenviar o convite. */
export function mensagemDoErroDoConvite(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	switch (erro.codigo) {
		case 'EMAIL_JA_CADASTRADO':
			return erro.detalhes.ativo === 'false'
				? 'Este e-mail é de alguém desativado. Reative a pessoa na aba Desativados.'
				: 'Este e-mail já é de alguém da equipe.'
		case 'EMAIL_DO_CONVITE_FALHOU':
			return 'O convite foi criado, mas o e-mail não saiu. Use "Reenviar convite" na linha dele.'
		case 'EMAIL_JA_CONVIDADO':
			return 'Este e-mail já tem convite esperando. Use "Reenviar convite" na linha dele.'
		// Só a API de antes recusa assim (os três vão no aceite desde 06/10): a Vercel publica antes do
		// Render, e o diálogo já não tem os campos. Sai junto de `CAMINHOS_DO_GERENTE`.
		case 'DADOS_DO_CORRETOR_OBRIGATORIOS':
			return 'O convite de corretor está sendo atualizado. Tente de novo em alguns minutos.'
		case 'CONVITE_JA_UTILIZADO':
			return 'Este convite já foi aceito.'
		case 'CONVITE_NAO_ENCONTRADO':
			return 'Este convite não existe mais.'
		default:
			return GENERICA
	}
}
