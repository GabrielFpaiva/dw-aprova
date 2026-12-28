import { RETOMADO } from '@followup/repositories'
import { alvoDescrito } from '@shared/db/alvoNoSql'
import { db } from '@shared/db/drizzle'
import type { TitularDoPedido } from '@titular/entities'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type DadosDoTitular, LeiturasDaCopia } from './LeiturasDaCopia'

type Linha = Record<string, unknown>

const data = (valor: unknown): Date => new Date(valor as string)
const dataOuNulo = (valor: unknown): Date | null => (valor ? new Date(valor as string) : null)
const texto = (valor: unknown): string | null =>
	valor === null || valor === undefined ? null : String(valor)

/** "Reserva do Vale · A · 704": o imóvel como o titular o reconhece. */
/** O imóvel da linha: a unidade (o de antes) ou o empreendimento com a preferência de andar (task 93). */
const imovel = (origem: string) => alvoDescrito('e', 'u', origem)

type Leitor = Pick<typeof db, 'execute'>

/** O motivo com que a cópia lista a pré-análise entre as concessões de acesso (task 106.5). */
const MOTIVO_DA_PRE_ANALISE = 'Pré-análise dos documentos enviados pelo app'

const secaoDoLead = (l: Linha): DadosDoTitular['lead'][number] => ({
	estado: String(l.estado),
	motivoLiberacao: texto(l.motivo_liberacao),
	liberadoEm: dataOuNulo(l.liberado_em),
	desde: data(l.created_at),
	origem: texto(l.origem),
	observacao: texto(l.observacao),
	campanha: texto(l.campanha),
	anuncio: texto(l.anuncio),
	link: texto(l.link),
	triagem: texto(l.triagem),
	triagemDescricao: texto(l.triagem_descricao),
	nome: texto(l.nome),
	telefone: texto(l.telefone),
})

const simNao = (valor: unknown): boolean | null =>
	valor === null || valor === undefined ? null : Boolean(valor)

/**
 * As conversas da Duda cujo lead é o do titular, com as mensagens. Duas consultas, agrupadas por um `Map`: um `filter` por
 * conversa seria quadrático numa conversa longa. A mensagem atrasada (o eco que a Meta manda depois) sai pela hora dela.
 */
async function conversasDoTitular(
	leitor: Leitor,
	doTitular: ReturnType<typeof sql>,
): Promise<DadosDoTitular['conversas']> {
	const { rows: conversas } = await leitor.execute<Linha>(sql`
		select v.id, v.canal, v.contato, v.estado, v.created_at, v.anuncio_id, v.anuncio_titulo, v.nome, v.telefone,
			v.renda_centavos, v.carteira_assinada, v.fgts, v.restricao_no_nome, v.interesse,
			v.perfil_nome, v.perfil_username, v.chamado_motivo
		from conversa v join lead l on l.id = v.lead_id
		where ${doTitular}
		order by v.created_at, v.id
	`)
	if (conversas.length === 0) return []
	const { rows: mensagens } = await leitor.execute<Linha>(sql`
		select m.conversa_id, m.autor, m.texto, m.em
		from mensagem m join conversa v on v.id = m.conversa_id join lead l on l.id = v.lead_id
		where ${doTitular}
		-- pela hora, que o PDF imprime; no empate (as partes do bot no mesmo milissegundo), pela ordem gravada
		order by m.em, m.ordem
	`)
	const porConversa = new Map<unknown, DadosDoTitular['conversas'][number]['mensagens']>()
	for (const m of mensagens) {
		const lista = porConversa.get(m.conversa_id) ?? []
		lista.push({ autor: String(m.autor), texto: String(m.texto), em: data(m.em) })
		porConversa.set(m.conversa_id, lista)
	}
	return conversas.map(v => ({
		canal: String(v.canal),
		contato: String(v.contato),
		estado: String(v.estado),
		desde: data(v.created_at),
		anuncio: v.anuncio_id ? [v.anuncio_id, v.anuncio_titulo].filter(Boolean).join(' · ') : null,
		nome: texto(v.nome),
		telefone: texto(v.telefone),
		rendaCentavos: v.renda_centavos === null ? null : Number(v.renda_centavos),
		carteiraAssinada: simNao(v.carteira_assinada),
		fgts: simNao(v.fgts),
		restricaoNoNome: simNao(v.restricao_no_nome),
		interesse: texto(v.interesse),
		perfil: [v.perfil_nome, v.perfil_username && `(@${v.perfil_username})`].filter(Boolean).join(' ') || null,
		motivoDoChamado: texto(v.chamado_motivo),
		mensagens: porConversa.get(v.id) ?? [],
	}))
}

const registroDeAcao = (a: Linha): DadosDoTitular['registroDeAcoes'][number] => ({
	acao: String(a.acao),
	quem: texto(a.autor_nome),
	papel: texto(a.autor_papel),
	em: data(a.em),
})

const pedidosComRespostas = (pedidos: Linha[], respostas: Linha[]): DadosDoTitular['pedidos'] =>
	pedidos.map(p => ({
		tipo: String(p.tipo),
		estado: String(p.estado),
		recebidoEm: data(p.recebido_em),
		respostas: respostas
			.filter(r => r.pedido_id === p.id && r.texto)
			.map(r => ({ texto: String(r.texto), em: data(r.em) })),
	}))

/**
 * As seções da cópia, uma consulta cada, todas presas ao `cliente_id` — o teste semeia um segundo
 * titular para provar que nada dele aparece. Ordem cronológica dentro de cada seção.
 *
 * Todas numa transação só de leitura, em `repeatable read`: as consultas veem o mesmo
 * instante do banco, e a cópia não mistura uma negociação de antes com um documento de depois.
 */
@injectable()
export class DrizzleLeiturasDaCopia extends LeiturasDaCopia {
	async dadosDoTitular(titular: TitularDoPedido): Promise<DadosDoTitular | null> {
		return db.transaction(
			async tx => {
				if (titular.tipo === 'CLIENTE') return this.ler(tx, titular.id)
				const [lead] = (
					await tx.execute<{ cliente_id: string | null }>(
						sql`select cliente_id from lead where id = ${titular.id}`,
					)
				).rows
				if (!lead) return null
				return lead.cliente_id ? this.ler(tx, lead.cliente_id) : this.lerDoLead(tx, titular.id)
			},
			{ isolationLevel: 'repeatable read', accessMode: 'read only' },
		)
	}

	/**
	 * O lead da página de captura sem cliente (task 75): o nome e o WhatsApp que a pessoa deixou, de onde veio
	 * e a triagem (o acompanhamento comercial), o que se fez com o lead (o registro de ações) e os pedidos dela.
	 * Não há CPF, jornada, negociação nem documento: essas seções vão vazias, e o PDF diz "nada registrado".
	 */
	private async lerDoLead(leitor: Leitor, leadId: string): Promise<DadosDoTitular | null> {
		const linhas = async (consulta: ReturnType<typeof sql>): Promise<Linha[]> =>
			(await leitor.execute<Linha>(consulta)).rows
		const [l] = await linhas(sql`
			select estado, motivo_liberacao, liberado_em, created_at, origem, observacao, campanha, anuncio, link,
				triagem, triagem_descricao, nome, telefone
			from lead where id = ${leadId}
		`)
		if (!l) return null
		const [acoes, pedidos, respostas, conversas] = await Promise.all([
			linhas(sql`select acao, autor_nome, autor_papel, em from evento_auditoria
				where (entidade = 'lead' and entidade_id = ${leadId})
					or (entidade = 'pedido_titular' and entidade_id in (select id from pedido_titular where lead_id = ${leadId}))
				order by em`),
			linhas(sql`select id, tipo, estado, recebido_em from pedido_titular
				where lead_id = ${leadId} order by recebido_em`),
			linhas(sql`select e.pedido_id, e.texto, e.em from evento_pedido_titular e
				join pedido_titular p on p.id = e.pedido_id
				where p.lead_id = ${leadId} and e.tipo in ('RESPONDIDO', 'RECUSADO') order by e.em, e.ordem`),
			conversasDoTitular(leitor, sql`l.id = ${leadId}`),
		])
		return {
			cadastro: {
				nome: texto(l.nome),
				cpf: null,
				email: null,
				telefone: texto(l.telefone),
				endereco: null,
				origem: 'CAPTURA',
				desde: data(l.created_at),
				renda: null,
				rendaValorCentavos: null,
				estadoCivil: null,
				primeiroImovel: null,
			},
			jornada: [],
			lead: [secaoDoLead(l)],
			conversas,
			interesses: [],
			visitas: [],
			negociacoes: [],
			financiamento: [],
			consultasDeCredito: [],
			documentos: [],
			acessosAosDocumentos: [],
			concessoesDeAcesso: [],
			// o follow-up é do cliente (task 71): o lead da captura não tem
			followUps: [],
			registroDeAcoes: acoes.map(registroDeAcao),
			aparelhos: [],
			pedidos: pedidosComRespostas(pedidos, respostas),
			arquivos: [],
		}
	}

	private async ler(leitor: Leitor, clienteId: string): Promise<DadosDoTitular | null> {
		const linhas = async (consulta: ReturnType<typeof sql>): Promise<Linha[]> =>
			(await leitor.execute<Linha>(consulta)).rows
		const [c] = await linhas(sql`
			select nome, cpf, email, telefone, endereco, origem, created_at, renda_tipo, renda_valor_centavos,
				estado_civil, primeiro_imovel
			from cliente where id = ${clienteId}
		`)
		if (!c) return null

		const [
			jornada,
			lead,
			interesses,
			visitas,
			remarcacoes,
			negociacoes,
			anotacoes,
			processos,
			simulacoes,
			retornos,
			consultas,
			documentos,
			acessos,
			concessoes,
			acoes,
			aparelhos,
			pedidos,
			respostas,
			followUps,
			conversas,
		] = await Promise.all([
			// A renda saiu da jornada (spec 2026-09-28-documentos-em-duas-levas): vai no cadastro.
			linhas(sql`select estado, documentos_enviados, created_at from jornada
				where cliente_id = ${clienteId} order by created_at`),
			linhas(sql`select estado, motivo_liberacao, liberado_em, created_at, origem, observacao,
				campanha, anuncio, link, triagem, triagem_descricao, nome, telefone from lead
				where cliente_id = ${clienteId} order by created_at`),
			linhas(sql`select ${imovel('i')} as imovel, i.estado, i.observacao, i.created_at, i.encerrado_em
				from interesse i left join unidade u on u.id = i.unidade_id join empreendimento e on e.id = i.empreendimento_id
				where i.cliente_id = ${clienteId} order by i.created_at`),
			linhas(sql`select v.id, ${imovel('vi')} as imovel, v.inicio_em, v.local, v.motivo_encerramento, v.encerrada_em
				from visita v join interesse vi on vi.id = v.interesse_id
				left join unidade u on u.id = v.unidade_id join empreendimento e on e.id = v.empreendimento_id
				where v.cliente_id = ${clienteId} order by v.inicio_em`),
			linhas(sql`select h.visita_id, h.inicio_anterior, h.inicio_novo, h.motivo
				from visita_historico h join visita v on v.id = h.visita_id
				where v.cliente_id = ${clienteId} order by h.remarcado_em`),
			linhas(sql`select n.id, ${imovel('n')} as imovel, n.etapa, uc.nome as corretor, us.nome as correspondente,
					n.created_at, n.encerrada_em, n.motivo_encerramento
				from negociacao n left join unidade u on u.id = n.unidade_id join empreendimento e on e.id = n.empreendimento_id
				left join usuario uc on uc.id = n.corretor_id left join usuario us on us.id = n.correspondente_id
				where n.cliente_id = ${clienteId} order by n.created_at`),
			linhas(sql`select a.negociacao_id, a.texto, ua.nome as autor, a.em
				from anotacao_da_negociacao a join negociacao n on n.id = a.negociacao_id
				join usuario ua on ua.id = a.autor_id
				where n.cliente_id = ${clienteId} order by a.em, a.id`),
			linhas(sql`select p.id, p.etapa, p.protocolo, p.criado_em, p.credito_resultado, p.credito_condicao, p.credito_em,
				p.credito_descricao
				from processo_caixa p join negociacao n on n.id = p.negociacao_id
				where n.cliente_id = ${clienteId} order by p.criado_em`),
			linhas(sql`select s.processo_id, s.valor_unidade, s.renda_considerada, s.entrada, s.subsidio,
					s.valor_financiado, s.parcela_estimada, s.prazo_meses, s.registrada_em
				from simulacao s join processo_caixa p on p.id = s.processo_id join negociacao n on n.id = p.negociacao_id
				where n.cliente_id = ${clienteId} order by s.registrada_em`),
			linhas(sql`select r.processo_id, r.tipo, r.descricao, r.recebido_em, r.resolvido_em, ur.nome as resolvido_por
				from retorno_caixa r join processo_caixa p on p.id = r.processo_id join negociacao n on n.id = p.negociacao_id
				left join usuario ur on ur.id = r.resolvido_por
				where n.cliente_id = ${clienteId} order by r.recebido_em`),
			// A consulta é de um CPF, sem `cliente_id` (nasce antes do cliente): liga pelo CPF, que é
			// único em `cliente`. Nunca o `erro` nem nada do bureau.
			linhas(sql`select cs.consultada_em, cs.resultado, u.nome as quem
				from consulta_serasa cs join cliente c on c.cpf = cs.cpf
				left join usuario u on u.id = cs.autor_id
				where c.id = ${clienteId} order by cs.consultada_em`),
			linhas(sql`select id, tipo, nome_personalizado, situacao, origem, nome_arquivo, content_type, enviado_em,
					motivo_devolucao
				from documento where cliente_id = ${clienteId} order by created_at`),
			// o personalizado (task 89) é dito pelo nome da vaga: "Documento personalizado" não diz qual é
			linhas(sql`select coalesce(d.nome_personalizado, d.tipo::text) as documento, u.nome as quem, ev.acao,
					ev.finalidade, ev.descricao, ev.em
				from evento_documento ev join documento d on d.id = ev.documento_id
				left join usuario u on u.id = ev.usuario_id
				where d.cliente_id = ${clienteId} order by ev.em`),
			/**
			 * As concessões de acesso aos documentos, e a da pré-análise (task 106.5, E-12): o correspondente dela
			 * alcança os documentos do onboarding enquanto ela está aberta (sem prazo) e até encerrar. A que nasceu
			 * órfã não deu acesso a ninguém; a que ficou órfã pela saída do correspondente lista quem saiu.
			 *
			 * A linha da `pre_analise` é uma por cliente e se sobrescreve (a saída do correspondente a deixa órfã, a
			 * reabertura escolhe outro): ela diz só quem tem o acesso agora, ou o teve na última abertura. Quem o teve
			 * antes sai da trilha (revisão da branch da task 106.5, LGPD), com o fim do acesso: o evento do cliente cujo
			 * `dados.preAnalise` tira alguém (`correspondenteAntes` diferente de `correspondenteDepois`), e a saída do
			 * correspondente (`desativar_usuario`, `editar_permissoes`), que não tem cliente e lista os clientes em
			 * `preAnalisesOrfas` — quem perdeu é a entidade do evento.
			 *
			 * O encerramento da última abertura está na linha e no evento: o evento sai (o que tira o correspondente da
			 * linha, sem ninguém depois, desde a `aberta_em`), e fica a linha. `desde` é só a ordem: quando a pessoa
			 * ganhou o acesso pela trilha, ou a abertura da linha, ou o fim, quando a trilha não diz.
			 */
			linhas(sql`select quem, motivo, expira_em from (
					select u.nome as quem, a.motivo, a.expira_em, a.created_at as desde
					from acesso_documento a join negociacao n on n.id = a.negociacao_id
					left join usuario u on u.id = a.concedido_a
					where n.cliente_id = ${clienteId}
					union all
					select u.nome, ${MOTIVO_DA_PRE_ANALISE}, pa.encerrada_em, coalesce(
						(select max(g.em) from evento_auditoria g
						where g.cliente_id = ${clienteId}
							and g.dados -> 'preAnalise' ->> 'correspondenteDepois' = pa.correspondente_id::text),
						pa.aberta_em)
					from pre_analise pa left join usuario u on u.id = pa.correspondente_id
					where pa.cliente_id = ${clienteId} and pa.correspondente_id is not null
					union all
					select u.nome, ${MOTIVO_DA_PRE_ANALISE}, perdas.em, coalesce(
						(select max(g.em) from evento_auditoria g
						where g.cliente_id = ${clienteId}
							and g.dados -> 'preAnalise' ->> 'correspondenteDepois' = perdas.quem_id
							and g.em <= perdas.em),
						perdas.em)
					from (
						select ev.dados -> 'preAnalise' ->> 'correspondenteAntes' as quem_id, ev.em
						from evento_auditoria ev left join pre_analise pa on pa.cliente_id = ev.cliente_id
						where ev.cliente_id = ${clienteId}
							and ev.dados -> 'preAnalise' ->> 'correspondenteAntes' is not null
							and ev.dados -> 'preAnalise' ->> 'correspondenteAntes'
								is distinct from ev.dados -> 'preAnalise' ->> 'correspondenteDepois'
							and not coalesce(
								pa.encerrada_em is not null
									and ev.dados -> 'preAnalise' ->> 'correspondenteAntes' = pa.correspondente_id::text
									and ev.dados -> 'preAnalise' ->> 'correspondenteDepois' is null
									and ev.em >= pa.aberta_em,
								false)
						union all
						select ev.entidade_id::text, ev.em
						from evento_auditoria ev
						where ev.acao in ('desativar_usuario', 'editar_permissoes')
							and ev.dados -> 'preAnalisesOrfas' @> ${JSON.stringify([clienteId])}::jsonb
					) perdas left join usuario u on u.id::text = perdas.quem_id
				) concessoes order by desde, expira_em nulls last`),
			/**
			 * O do cliente, e o que foi feito antes do vínculo no lead da captura (task 75), que não tinha
			 * cliente: o do lead de hoje, o do lead da captura fundido (achado pelo `vincular_lead`) e o dos
			 * pedidos do titular que passaram ao cliente. Pelo índice da entidade (`evento_auditoria_entidade_idx`).
			 */
			linhas(sql`select acao, autor_nome, autor_papel, em from evento_auditoria
				where cliente_id = ${clienteId}
					or (entidade = 'lead' and entidade_id in (
						select id from lead where cliente_id = ${clienteId}
						union
						select (v.dados ->> 'leadDaCapturaId')::uuid from evento_auditoria v
						where v.cliente_id = ${clienteId} and v.acao = 'vincular_lead'
					))
					or (entidade = 'pedido_titular' and entidade_id in (
						select id from pedido_titular where cliente_id = ${clienteId}
					))
				order by em`),
			linhas(sql`select plataforma, registrado_em from dispositivo
				where cliente_id = ${clienteId} order by registrado_em`),
			linhas(sql`select id, tipo, estado, recebido_em from pedido_titular
				where cliente_id = ${clienteId} order by recebido_em`),
			linhas(sql`select e.pedido_id, e.texto, e.em from evento_pedido_titular e
				join pedido_titular p on p.id = e.pedido_id
				where p.cliente_id = ${clienteId} and e.tipo in ('RESPONDIDO', 'RECUSADO') order by e.em, e.ordem`),
			// o retomado pela mesma regra da lista e da rotina (`RETOMADO`, review da #191)
			linhas(sql`select f.motivo, f.estado, f.proximo_contato_em::text as proximo_contato_em, f.contatos,
					f.criado_em, f.encerrado_em, f.encerramento, ${RETOMADO} as retomado
				from follow_up f where f.cliente_id = ${clienteId} order by f.criado_em, f.id`),
			conversasDoTitular(leitor, sql`l.cliente_id = ${clienteId}`),
		])

		return {
			cadastro: {
				nome: texto(c.nome),
				cpf: String(c.cpf),
				email: texto(c.email),
				telefone: texto(c.telefone),
				endereco: texto(c.endereco),
				origem: String(c.origem),
				desde: data(c.created_at),
				renda: texto(c.renda_tipo),
				rendaValorCentavos: c.renda_valor_centavos === null ? null : Number(c.renda_valor_centavos),
				estadoCivil: texto(c.estado_civil),
				primeiroImovel: c.primeiro_imovel === null ? null : Boolean(c.primeiro_imovel),
			},
			jornada: jornada.map(j => ({
				estado: String(j.estado),
				documentosEnviados: Number(j.documentos_enviados),
				desde: data(j.created_at),
			})),
			lead: lead.map(secaoDoLead),
			conversas,
			interesses: interesses.map(i => ({
				imovel: String(i.imovel),
				estado: String(i.estado),
				observacao: texto(i.observacao),
				desde: data(i.created_at),
				encerradoEm: dataOuNulo(i.encerrado_em),
			})),
			visitas: visitas.map(v => ({
				imovel: String(v.imovel),
				inicio: data(v.inicio_em),
				local: String(v.local),
				desfecho: texto(v.motivo_encerramento),
				encerradaEm: dataOuNulo(v.encerrada_em),
				remarcacoes: remarcacoes
					.filter(r => r.visita_id === v.id)
					.map(r => ({ de: data(r.inicio_anterior), para: data(r.inicio_novo), motivo: texto(r.motivo) })),
			})),
			negociacoes: negociacoes.map(n => ({
				imovel: String(n.imovel),
				etapa: String(n.etapa),
				corretor: texto(n.corretor),
				correspondente: texto(n.correspondente),
				desde: data(n.created_at),
				encerradaEm: dataOuNulo(n.encerrada_em),
				motivoEncerramento: texto(n.motivo_encerramento),
				anotacoes: anotacoes
					.filter(a => a.negociacao_id === n.id)
					.map(a => ({ texto: String(a.texto), autor: String(a.autor), em: data(a.em) })),
			})),
			followUps: followUps.map(f => ({
				motivo: String(f.motivo),
				estado: String(f.estado),
				proximoContatoEm: String(f.proximo_contato_em),
				contatos: Number(f.contatos),
				desde: data(f.criado_em),
				encerradoEm: dataOuNulo(f.encerrado_em),
				encerramento: texto(f.encerramento),
				retomado: f.retomado === true,
			})),
			financiamento: processos.map(p => ({
				etapa: String(p.etapa),
				protocolo: texto(p.protocolo),
				desde: data(p.criado_em),
				credito: p.credito_resultado
					? {
							resultado: String(p.credito_resultado),
							condicao: texto(p.credito_condicao),
							em: data(p.credito_em),
							descricao: texto(p.credito_descricao),
						}
					: null,
				simulacoes: simulacoes
					.filter(s => s.processo_id === p.id)
					.map(s => ({
						valorUnidade: String(s.valor_unidade),
						rendaConsiderada: String(s.renda_considerada),
						entrada: String(s.entrada),
						subsidio: String(s.subsidio),
						valorFinanciado: String(s.valor_financiado),
						parcela: String(s.parcela_estimada),
						prazoMeses: Number(s.prazo_meses),
						em: data(s.registrada_em),
					})),
				retornos: retornos
					.filter(r => r.processo_id === p.id)
					.map(r => ({
						tipo: String(r.tipo),
						descricao: texto(r.descricao),
						recebidoEm: data(r.recebido_em),
						resolvidoEm: dataOuNulo(r.resolvido_em),
						resolvidoPor: texto(r.resolvido_por),
					})),
			})),
			consultasDeCredito: consultas.map(c => ({
				em: data(c.consultada_em),
				resultado: String(c.resultado),
				quem: texto(c.quem),
			})),
			documentos: documentos.map(d => ({
				tipo: String(d.tipo),
				nome: texto(d.nome_personalizado),
				situacao: String(d.situacao),
				origem: String(d.origem),
				nomeArquivo: String(d.nome_arquivo),
				enviadoEm: dataOuNulo(d.enviado_em),
				motivoDevolucao: texto(d.motivo_devolucao),
			})),
			acessosAosDocumentos: acessos.map(a => ({
				documento: String(a.documento),
				quem: texto(a.quem),
				acao: String(a.acao),
				finalidade: texto(a.finalidade),
				descricao: texto(a.descricao),
				em: data(a.em),
			})),
			concessoesDeAcesso: concessoes.map(a => ({
				quem: texto(a.quem),
				motivo: String(a.motivo),
				ate: dataOuNulo(a.expira_em),
			})),
			registroDeAcoes: acoes.map(registroDeAcao),
			aparelhos: aparelhos.map(a => ({
				plataforma: String(a.plataforma),
				registradoEm: data(a.registrado_em),
			})),
			pedidos: pedidosComRespostas(pedidos, respostas),
			arquivos: documentos
				.filter(d => d.situacao !== 'ENVIANDO' && d.situacao !== 'ABANDONADO')
				.map(d => ({
					chave: `documento/${d.id}`,
					tipo: String(d.tipo),
					nomeArquivo: String(d.nome_arquivo),
					contentType: String(d.content_type),
				})),
		}
	}
}
