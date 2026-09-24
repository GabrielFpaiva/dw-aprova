import { mascararCpf, mascararTelefone, mesCivil } from '@hub/objects'
import { prazosVigentes } from '@regra/repositories'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	ETAPAS_ENCERRADAS,
	empreendimento,
	eventoAuditoria,
	lead,
	negociacao,
	solicitacao,
	unidade,
	usuario,
} from '@shared/db/drizzle/schema'
import { and, asc, count, eq, gte, inArray, lt, notExists, notInArray, type SQL, sql } from 'drizzle-orm'
import { type AnyPgColumn, alias } from 'drizzle-orm/pg-core'
import { injectable } from 'tsyringe-neo'
import * as doCorrespondente from './DrizzleLeiturasDoCorrespondente'
import * as doCorretor from './DrizzleLeiturasDoCorretor'
import * as doDono from './DrizzleLeiturasDoDono'
import * as doTitular from './DrizzleLeiturasDoTitular'
import {
	ABAS_DA_CARTEIRA,
	ABAS_DE_FINANCIAMENTO,
	type AbaDaCarteira,
	type AbaDaCarteiraDoCorretor,
	type AbaDaEquipe,
	type AbaDeFinanciamento,
	type AbaDeNegociacoes,
	type CarteiraLida,
	type ClienteNaCarteiraLido,
	type DecisaoPendenteLida,
	type DetalheDaNegociacaoLido,
	type DetalheDoClienteLido,
	type DetalheDoPedidoLido,
	type DetalheDoProcessoLido,
	type DisponibilidadeLida,
	type DocumentoEmRevisaoLido,
	type EquipeLida,
	ESTADOS_DA_FILA,
	ESTADOS_DE_UNIDADE,
	type EstadoDeUnidade,
	type EstadoNaFila,
	type EstadoNaFilaDoCorretor,
	type EstoqueLido,
	type FilaDeLeadsLida,
	type FilaDePedidosLida,
	type FilaDeProcessosLida,
	type FiltroDaTrilha,
	type FiltroDePedidos,
	LeiturasDoHub,
	type ListaDeNegociacoesLida,
	type NegociacaoNaListaLida,
	PASSOS_DA_JORNADA,
	type PassoLido,
	type ProcessoDoCorrespondenteLido,
	type TitularLido,
	type TrilhaLida,
	type UnidadesLidas,
	type VisaoGeralDoCorrespondenteLida,
	type VisaoGeralDoDonoLida,
	type VisaoGeralLida,
} from './LeiturasDoHub'

const DIA_MS = 24 * 60 * 60 * 1000
const SEMANA_MS = 7 * DIA_MS

const contar = (condicao: SQL) => sql<number>`count(*) filter (where ${condicao})`.mapWith(Number)

/** "Vista Norte · T1 · 302" — o jeito como toda tela do Hub nomeia uma unidade. */
const nomeDaUnidade = (emp: { nome: AnyPgColumn }, uni: { bloco: AnyPgColumn; numero: AnyPgColumn }) =>
	sql<string>`${emp.nome} || ' · ' || ${uni.bloco} || ' · ' || ${uni.numero}`

/**
 * Uma linha por cliente, com a etapa comercial já reduzida. A redução, do mais avançado para
 * o menos: contrato assinado (ou entregue) > pendência na Caixa > financiamento (processo
 * aberto ou etapa de financiamento) > negociação viva > o estado do interesse vivo mais recente
 * > sem negociação. Unidade e correspondente vêm da negociação que decide a etapa; sem ela, do
 * interesse. É compartilhada pela carteira (A03) e pelo detalhe do cliente (A04).
 */
const CARTEIRA = sql`
	with neg as (
		select distinct on (n.cliente_id)
			n.cliente_id, n.etapa, n.unidade_id, n.correspondente_id, n.updated_at,
			p.etapa as processo_etapa
		from negociacao n
		left join processo_caixa p on p.negociacao_id = n.id and p.encerrado_em is null
		where n.etapa <> 'CANCELADA'
		order by n.cliente_id, n.created_at desc
	),
	int as (
		select distinct on (i.cliente_id) i.cliente_id, i.estado, i.unidade_id, i.updated_at
		from interesse i
		where i.estado not in ('CONVERTIDO', 'NAO_SELECIONADO')
		order by i.cliente_id, i.updated_at desc
	),
	carteira as (
		select
			c.id,
			coalesce(c.nome, 'Cliente sem nome') as nome,
			c.cpf,
			c.created_at,
			c.telefone,
			c.corretor_id,
			coalesce(neg.unidade_id, int.unidade_id) as unidade_id,
			neg.correspondente_id,
			greatest(c.updated_at, neg.updated_at, int.updated_at) as atualizado_em,
			case
				when neg.etapa in ('CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE') then 'CONTRATO_ASSINADO'
				when neg.processo_etapa = 'PENDENCIA' then 'PENDENCIA'
				when neg.processo_etapa is not null or neg.etapa = 'FINANCIAMENTO_EM_ANDAMENTO' then 'FINANCIAMENTO'
				when neg.etapa is not null then 'NEGOCIACAO_INICIADA'
				when int.estado = 'UNIDADE_ESCOLHIDA' then 'UNIDADE_ESCOLHIDA'
				when int.estado = 'VISITA_AGENDADA' then 'VISITA_AGENDADA'
				when int.estado is not null then 'INTERESSE_RECEBIDO'
				else 'SEM_NEGOCIACAO'
			end as etapa
		from cliente c
		left join neg on neg.cliente_id = c.id
		left join int on int.cliente_id = c.id
	)
`

const LINHA_DA_CARTEIRA = sql`
	select
		carteira.id, carteira.nome, carteira.cpf, carteira.etapa, carteira.atualizado_em,
		case when u.id is null then null else e.nome || ' · ' || u.bloco || ' · ' || u.numero end as unidade,
		corretor.nome as corretor,
		correspondente.nome as correspondente
	from carteira
	left join unidade u on u.id = carteira.unidade_id
	left join empreendimento e on e.id = u.empreendimento_id
	left join usuario corretor on corretor.id = carteira.corretor_id
	left join usuario correspondente on correspondente.id = carteira.correspondente_id
`

type LinhaCarteira = {
	id: string
	nome: string
	cpf: string
	etapa: ClienteNaCarteiraLido['etapa']
	atualizado_em: Date
	unidade: string | null
	corretor: string | null
	correspondente: string | null
}

const paraCliente = (l: LinhaCarteira): ClienteNaCarteiraLido => ({
	id: l.id,
	nome: l.nome,
	cpf: mascararCpf(l.cpf),
	unidade: l.unidade,
	corretor: l.corretor,
	correspondente: l.correspondente,
	atualizadoEm: new Date(l.atualizado_em),
	etapa: l.etapa,
})

/**
 * Uma linha por negociação, com a situação que a lista (A05) mostra: um pedido pendente vence
 * o processo Caixa, que vence a etapa da negociação.
 */
const NEGOCIACOES = sql`
	with neg as (
		select n.*,
			(select s.tipo from solicitacao s
				where s.negociacao_id = n.id and s.estado = 'PENDENTE' and s.tipo in ('TROCA_DE_UNIDADE', 'CANCELAMENTO')
				limit 1) as pedido,
			(select p.etapa from processo_caixa p
				where p.negociacao_id = n.id and p.encerrado_em is null
				order by p.criado_em desc limit 1) as processo_etapa
		from negociacao n
	)
`

const LINHA_DA_NEGOCIACAO = sql`
	select
		neg.id, neg.cliente_id, neg.created_at, neg.updated_at, neg.corretor_id,
		coalesce(c.nome, 'Cliente sem nome') as cliente,
		e.nome || ' · ' || u.bloco || ' · ' || u.numero as unidade,
		u.valor::text as valor,
		corretor.nome as corretor,
		case
			when neg.pedido = 'TROCA_DE_UNIDADE' then 'TROCA_SOLICITADA'
			when neg.pedido = 'CANCELAMENTO' then 'CANCELAMENTO_SOLICITADO'
			when neg.etapa = 'CANCELADA' then 'CANCELADA'
			when neg.etapa = 'IMOVEL_ENTREGUE' then 'ENTREGUE'
			when neg.etapa = 'CONTRATO_ASSINADO' then 'CONTRATO_ASSINADO'
			when neg.processo_etapa = 'PENDENCIA' then 'PENDENCIA_CAIXA'
			when neg.processo_etapa = 'SIMULACAO' then 'SIMULACAO_CAIXA'
			when neg.processo_etapa = 'DOCUMENTOS_RECEBIDOS' then 'DOCUMENTOS'
			when neg.processo_etapa is not null or neg.etapa = 'FINANCIAMENTO_EM_ANDAMENTO' then 'FINANCIAMENTO'
			else 'INICIADA'
		end as situacao
	from neg
	join cliente c on c.id = neg.cliente_id
	join unidade u on u.id = neg.unidade_id
	join empreendimento e on e.id = u.empreendimento_id
	join usuario corretor on corretor.id = neg.corretor_id
`

type LinhaNegociacao = {
	id: string
	cliente_id: string
	created_at: string | Date
	updated_at: string | Date
	cliente: string
	unidade: string
	valor: string
	corretor: string
	situacao: NegociacaoNaListaLida['situacao']
}

/** `db.execute` cru devolve timestamp como texto; o builder do Drizzle devolveria Date. */
const data = (valor: Date | string | null | undefined): Date | null => (valor ? new Date(valor) : null)

/** O complemento que a jornada dá a cada etapa do processo Caixa. */
const TEXTO_DA_ETAPA_BANCARIA: Record<string, string> = {
	DOCUMENTOS_RECEBIDOS: 'documentos recebidos',
	SIMULACAO: 'simulação na Caixa',
	DOCUMENTACAO_ENVIADA: 'enviado à Caixa',
	EM_ANALISE: 'em análise na Caixa',
	PENDENCIA: 'pendência na Caixa',
	APROVADO: 'aprovado pela Caixa',
	CONTRATO_EMITIDO: 'contrato emitido',
	CONTRATO_ASSINADO: 'contrato assinado',
	RECUSADO: 'recusado pela Caixa',
	DESISTENCIA: 'encerrado por desistência',
}

const paraNegociacao = (l: LinhaNegociacao): NegociacaoNaListaLida => ({
	id: l.id,
	clienteId: l.cliente_id,
	cliente: l.cliente,
	unidade: l.unidade,
	corretor: l.corretor,
	valor: l.valor,
	atualizadoEm: data(l.updated_at) as Date,
	situacao: l.situacao,
})

const lista = (etapas: readonly string[]) =>
	sql.join(
		etapas.map(e => sql`${e}`),
		sql`, `,
	)

@injectable()
export class DrizzleLeiturasDoHub extends LeiturasDoHub {
	visaoGeralDoDono(agora: Date): Promise<VisaoGeralDoDonoLida> {
		return doDono.visaoGeralDoDono(() => this.filaDePedidosDoTitular(agora, {}))
	}

	async visaoGeral(agora: Date): Promise<VisaoGeralLida> {
		const viva = notInArray(negociacao.etapa, [...ETAPAS_ENCERRADAS])
		const semana = new Date(agora.getTime() - SEMANA_MS)
		const [ativas] = await db
			.select({
				total: count(),
				iniciadasNaSemana: sql<number>`count(*) filter (where ${negociacao.createdAt} >= ${semana})`.mapWith(
					Number,
				),
			})
			.from(negociacao)
			.where(viva)

		const vendasEntre = async ({ inicio, fim }: { inicio: Date; fim: Date }) => {
			const [linha] = await db
				.select({ total: count() })
				.from(eventoAuditoria)
				.where(
					and(
						eq(eventoAuditoria.acao, 'avancar_etapa'),
						sql`${eventoAuditoria.dados} ->> 'para' = 'CONTRATO_ASSINADO'`,
						gte(eventoAuditoria.em, inicio),
						lt(eventoAuditoria.em, fim),
					),
				)
			return linha?.total ?? 0
		}

		const decisoes = await this.decisoesPendentes()

		return {
			negociacoesAtivas: { total: ativas?.total ?? 0, iniciadasNaSemana: ativas?.iniciadasNaSemana ?? 0 },
			vendas: {
				noMes: await vendasEntre(mesCivil(agora)),
				noMesAnterior: await vendasEntre(mesCivil(agora, -1)),
			},
			decisoes,
		}
	}

	async filaDeLeads(agora: Date, estado?: EstadoNaFila): Promise<FilaDeLeadsLida> {
		/** O prazo de contato da `G05` — o mesmo que a B01 usa (`visaoGeralDoCorretor`). */
		const { leadSemContatoDias } = await prazosVigentes()
		/**
		 * Quem já tem negociação viva não está mais "para recuperar". A fila deriva do estágio
		 * real do cliente, e não da linha do lead sozinha: sem isto a mesma pessoa aparecia
		 * esperando o primeiro contato aqui e com o financiamento andando na carteira (A03).
		 * É o caso "cliente em dois estágios ao mesmo tempo" que a revisão do wireframe
		 * expôs, e na operação ele é o corretor ligando para quem já está comprando.
		 *
		 * Vale para a lista e para a contagem — as duas saem desta mesma régua, que é a dos
		 * índices únicos de `negociacao`. Os indicadores de recuperação (`recuperadosNoMes` e
		 * `recuperadosSobreContatados`) ficam de fora de propósito: medem trabalho feito no
		 * mês, e zerariam justamente quando o lead recuperado vira venda.
		 */
		const semNegociacaoViva = notExists(
			db
				.select({ um: sql`1` })
				.from(negociacao)
				.where(
					and(eq(negociacao.clienteId, lead.clienteId), notInArray(negociacao.etapa, [...ETAPAS_ENCERRADAS])),
				),
		)
		const naFila = and(inArray(lead.estado, [...ESTADOS_DA_FILA]), semNegociacaoViva) as SQL
		const mes = mesCivil(agora)
		const contatados = inArray(lead.estado, [
			'CONTATO_REALIZADO',
			'EM_AVALIACAO',
			'RECUPERADO',
			'SEM_POSSIBILIDADE',
		])
		const [n] = await db
			.select({
				naFila: contar(naFila),
				novosNaSemana: contar(and(naFila, gte(lead.createdAt, new Date(agora.getTime() - SEMANA_MS))) as SQL),
				contatoPendente: contar(and(eq(lead.estado, 'CONTATO_PENDENTE'), semNegociacaoViva) as SQL),
				contatoParado: contar(
					and(
						eq(lead.estado, 'CONTATO_PENDENTE'),
						lt(lead.updatedAt, new Date(agora.getTime() - leadSemContatoDias * DIA_MS)),
						semNegociacaoViva,
					) as SQL,
				),
				recuperadosNoMes: contar(
					and(
						eq(lead.estado, 'RECUPERADO'),
						gte(lead.liberadoEm, mes.inicio),
						lt(lead.liberadoEm, mes.fim),
					) as SQL,
				),
				recuperados: contar(eq(lead.estado, 'RECUPERADO')),
				contatados: contar(contatados),
				...Object.fromEntries(
					ESTADOS_DA_FILA.map(e => [e, contar(and(eq(lead.estado, e), semNegociacaoViva) as SQL)]),
				),
			})
			.from(lead)
		const numeros = n as Record<string, number>

		const linhas = await db
			.select({
				id: lead.id,
				clienteId: cliente.id,
				nome: sql<string>`coalesce(${cliente.nome}, 'Cliente sem nome')`,
				cpf: cliente.cpf,
				corretor: usuario.nome,
				desdeEm: lead.createdAt,
				estado: lead.estado,
			})
			.from(lead)
			.innerJoin(cliente, eq(cliente.id, lead.clienteId))
			.leftJoin(usuario, eq(usuario.id, cliente.corretorId))
			.where(estado ? (and(eq(lead.estado, estado), semNegociacaoViva) as SQL) : naFila)
			.orderBy(asc(lead.createdAt))
			.limit(50)

		return {
			indicadores: {
				naFila: numeros.naFila ?? 0,
				novosNaSemana: numeros.novosNaSemana ?? 0,
				contatoPendente: numeros.contatoPendente ?? 0,
				contatoParado: numeros.contatoParado ?? 0,
				recuperadosNoMes: numeros.recuperadosNoMes ?? 0,
				recuperadosSobreContatados: numeros.contatados
					? Math.round((100 * (numeros.recuperados ?? 0)) / numeros.contatados)
					: 0,
			},
			contagem: {
				TODOS: numeros.naFila ?? 0,
				...(Object.fromEntries(ESTADOS_DA_FILA.map(e => [e, numeros[e] ?? 0])) as Record<
					EstadoNaFila,
					number
				>),
			},
			leads: linhas.map(l => ({
				...l,
				cpf: mascararCpf(l.cpf),
				motivo: null,
				estado: l.estado as EstadoNaFila,
			})),
		}
	}

	async carteira(aba?: AbaDaCarteira, correspondenteId?: string): Promise<CarteiraLida> {
		const abas = Object.entries(ABAS_DA_CARTEIRA) as [AbaDaCarteira, readonly string[]][]
		/**
		 * O recorte do correspondente é a negociação que decide a etapa — a mesma de onde sai a
		 * coluna "correspondente". Cliente cuja negociação dele foi cancelada não é mais dele.
		 */
		const recorte = correspondenteId ? sql`carteira.correspondente_id = ${correspondenteId}` : sql`true`
		const contagens = await db.execute<Record<string, number>>(sql`
			${CARTEIRA}
			select count(*)::int as "TODOS",
			${sql.join(
				abas.map(
					([nome, etapas]) =>
						sql`count(*) filter (where etapa in (${lista(etapas)}))::int as ${sql.identifier(nome)}`,
				),
				sql`, `,
			)}
			from carteira
			where ${recorte}
		`)
		const filtro = aba
			? sql`where ${recorte} and carteira.etapa in (${lista(ABAS_DA_CARTEIRA[aba])})`
			: sql`where ${recorte}`
		const linhas = await db.execute<LinhaCarteira>(sql`
			${CARTEIRA}
			${LINHA_DA_CARTEIRA}
			${filtro}
			order by carteira.atualizado_em desc
			limit 50
		`)
		return {
			contagem: contagens.rows[0] as CarteiraLida['contagem'],
			clientes: linhas.rows.map(paraCliente),
		}
	}

	async clienteIdPorCpf(cpf: string): Promise<string | null> {
		const [linha] = await db.select({ id: cliente.id }).from(cliente).where(eq(cliente.cpf, cpf))
		return linha?.id ?? null
	}

	async detalheDoCliente(id: string, corretorId?: string): Promise<DetalheDoClienteLido | null> {
		const [base] = (
			await db.execute<{
				id: string
				nome: string
				cpf: string
				telefone: string | null
				created_at: Date
				etapa: string
				unidade_id: string | null
			}>(sql`
				${CARTEIRA}
				select id, nome, cpf, telefone, created_at, etapa, unidade_id from carteira
				where id = ${id} ${corretorId ? sql`and corretor_id = ${corretorId}` : sql``}
			`)
		).rows
		if (!base) return null

		const [contagem] = (
			await db.execute<DetalheDoClienteLido['contagem']>(sql`
				select
					(select count(*) from interesse where cliente_id = ${id})::int as interesses,
					(select count(*) from documento where cliente_id = ${id})::int as documentos,
					(select count(*) from visita where cliente_id = ${id})::int as visitas,
					(select count(*) from evento_auditoria where cliente_id = ${id})::int as historico
			`)
		).rows

		// A negociação que conta: a mais recente que não foi cancelada.
		const [neg] = (
			await db.execute<{
				id: string
				created_at: Date
				etapa: string
				unidade_id: string
				correspondente: string | null
				processo_em: Date | null
				processo_etapa: string | null
			}>(sql`
				select n.id, n.created_at, n.etapa, n.unidade_id, cor.nome as correspondente,
					p.criado_em as processo_em, p.etapa as processo_etapa
				from negociacao n
				left join usuario cor on cor.id = n.correspondente_id
				left join lateral (
					select criado_em, etapa from processo_caixa where negociacao_id = n.id order by criado_em desc limit 1
				) p on true
				where n.cliente_id = ${id} and n.etapa <> 'CANCELADA'
				order by n.created_at desc
				limit 1
			`)
		).rows

		const [marcos] = (
			await db.execute<{
				interesse_em: Date | null
				interesse_unidade: string | null
				contato_em: Date | null
				contato_autor: string | null
				visita_em: Date | null
				visita_estado: string | null
				visita_dia: string | null
				escolha_em: Date | null
				escolha_unidade: string | null
				contrato_em: Date | null
				entrega_em: Date | null
			}>(sql`
				with primeiro_interesse as (
					select i.created_at, e.nome || ' · ' || u.bloco || ' · ' || u.numero as unidade
					from interesse i join unidade u on u.id = i.unidade_id join empreendimento e on e.id = u.empreendimento_id
					where i.cliente_id = ${id} order by i.created_at limit 1
				),
				contato as (
					select em, autor_nome from evento_auditoria
					where cliente_id = ${id} and acao = 'avancar_interesse' and dados ->> 'estado' = 'CONTATO_REALIZADO'
					order by em limit 1
				),
				primeira_visita as (
					select created_at, estado, to_char(inicio_em at time zone 'America/Fortaleza', 'DD/MM') as dia
					from visita where cliente_id = ${id} order by created_at limit 1
				),
				escolha as (
					select ev.em, u.bloco || ' · ' || u.numero as unidade
					from evento_auditoria ev left join unidade u on u.id::text = ev.dados ->> 'unidadeId'
					where ev.cliente_id = ${id} and ev.acao = 'avancar_interesse' and ev.dados ->> 'estado' = 'UNIDADE_ESCOLHIDA'
					order by ev.em limit 1
				),
				etapa as (
					select dados ->> 'para' as para, min(em) as em from evento_auditoria
					where cliente_id = ${id} and acao = 'avancar_etapa' group by dados ->> 'para'
				)
				select
					(select created_at from primeiro_interesse) as interesse_em,
					(select unidade from primeiro_interesse) as interesse_unidade,
					(select em from contato) as contato_em,
					(select autor_nome from contato) as contato_autor,
					(select created_at from primeira_visita) as visita_em,
					(select estado from primeira_visita) as visita_estado,
					(select dia from primeira_visita) as visita_dia,
					(select em from escolha) as escolha_em,
					(select unidade from escolha) as escolha_unidade,
					(select em from etapa where para = 'CONTRATO_ASSINADO') as contrato_em,
					(select em from etapa where para = 'IMOVEL_ENTREGUE') as entrega_em
			`)
		).rows
		const bruto = marcos as NonNullable<typeof marcos>
		const m = {
			...bruto,
			interesse_em: data(bruto.interesse_em),
			contato_em: data(bruto.contato_em),
			visita_em: data(bruto.visita_em),
			escolha_em: data(bruto.escolha_em),
			contrato_em: data(bruto.contrato_em),
			entrega_em: data(bruto.entrega_em),
		}

		const alcancado: Record<
			(typeof PASSOS_DA_JORNADA)[number],
			{ em: Date | null; detalhe: string | null; alcancou: boolean }
		> = {
			INTERESSE_RECEBIDO: {
				em: m.interesse_em,
				detalhe: m.interesse_unidade,
				alcancou: m.interesse_em !== null,
			},
			CONTATO_REALIZADO: { em: m.contato_em, detalhe: m.contato_autor, alcancou: m.contato_em !== null },
			VISITA_AGENDADA: {
				em: m.visita_em,
				detalhe: m.visita_dia
					? m.visita_estado === 'REALIZADA'
						? `visita realizada em ${m.visita_dia}`
						: `visita em ${m.visita_dia}`
					: null,
				alcancou: m.visita_em !== null,
			},
			UNIDADE_ESCOLHIDA: {
				em: m.escolha_em,
				detalhe: m.escolha_unidade ? `${m.escolha_unidade} confirmada` : null,
				alcancou: m.escolha_em !== null,
			},
			NEGOCIACAO_INICIADA: {
				em: data(neg?.created_at),
				detalhe: neg ? 'unidade bloqueada para os demais' : null,
				alcancou: !!neg,
			},
			FINANCIAMENTO: {
				em: data(neg?.processo_em),
				detalhe: neg?.processo_etapa
					? [TEXTO_DA_ETAPA_BANCARIA[neg.processo_etapa] ?? neg.processo_etapa, neg.correspondente]
							.filter(Boolean)
							.join(' · ')
					: null,
				alcancou: !!neg?.processo_em || neg?.etapa === 'FINANCIAMENTO_EM_ANDAMENTO',
			},
			CONTRATO_ASSINADO: {
				em: m.contrato_em,
				detalhe: null,
				alcancou: m.contrato_em !== null || neg?.etapa === 'CONTRATO_ASSINADO',
			},
			IMOVEL_ENTREGUE: {
				em: m.entrega_em,
				detalhe: null,
				alcancou: m.entrega_em !== null || neg?.etapa === 'IMOVEL_ENTREGUE',
			},
		}
		const ultimo = PASSOS_DA_JORNADA.reduce((acc, passo, i) => (alcancado[passo].alcancou ? i : acc), -1)
		const fim = PASSOS_DA_JORNADA.length - 1
		const jornada: PassoLido[] = PASSOS_DA_JORNADA.map((passo, i) => ({
			passo,
			estado: i < ultimo || (i === ultimo && i === fim) ? 'feito' : i === ultimo ? 'atual' : 'futuro',
			em: i <= ultimo ? alcancado[passo].em : null,
			detalhe: i <= ultimo ? alcancado[passo].detalhe : null,
		}))

		const responsaveis = (
			await db.execute<{ papel: 'CORRETOR' | 'CORRESPONDENTE'; nome: string }>(sql`
				select 'CORRETOR' as papel, u.nome from cliente c join usuario u on u.id = c.corretor_id where c.id = ${id}
				union all
				select 'CORRESPONDENTE', u.nome from usuario u where u.id = (
					select correspondente_id from negociacao where cliente_id = ${id} and etapa <> 'CANCELADA'
					order by created_at desc limit 1
				)
			`)
		).rows

		/**
		 * A unidade sai do mesmo `carteira.unidade_id` que a lista (A03) usa — a da negociação
		 * quando existe, a do interesse vivo mais recente quando não. Enquanto esta consulta
		 * perguntava só à negociação, o cliente que ainda estava escolhendo aparecia com
		 * unidade na lista e sem unidade nenhuma aqui: duas telas, duas respostas sobre a
		 * mesma pessoa, que é o caso "mesma pessoa em empreendimentos diferentes" que a
		 * revisão do wireframe expôs.
		 */
		const [uni] = base.unidade_id
			? (
					await db.execute<NonNullable<DetalheDoClienteLido['unidade']>>(sql`
						select e.id as "empreendimentoId", e.nome as empreendimento, u.bloco, u.numero, u.andar, u.quartos,
							u.metragem::text as metragem, u.valor::text as valor, u.estado
						from unidade u join empreendimento e on e.id = u.empreendimento_id where u.id = ${base.unidade_id}
					`)
				).rows
			: []

		return {
			cliente: {
				id: base.id,
				nome: base.nome,
				cpf: mascararCpf(base.cpf),
				telefone: mascararTelefone(base.telefone),
				desdeEm: new Date(base.created_at),
				etapa: base.etapa as DetalheDoClienteLido['cliente']['etapa'],
			},
			contagem: contagem as DetalheDoClienteLido['contagem'],
			jornada,
			responsaveis,
			unidade: uni ?? null,
		}
	}

	/** Troca e cancelamento pendentes, os mais antigos primeiro (A01), ou só os de uma negociação (A06). */
	private decisoesPendentes(negociacaoId?: string): Promise<DecisaoPendenteLida[]> {
		const uAtual = alias(unidade, 'unidade_atual')
		const eAtual = alias(empreendimento, 'empreendimento_atual')
		const uNova = alias(unidade, 'unidade_nova')
		const eNova = alias(empreendimento, 'empreendimento_nova')
		return db
			.select({
				id: solicitacao.id,
				negociacaoId: solicitacao.negociacaoId,
				tipo: solicitacao.tipo,
				cliente: sql<string>`coalesce(${cliente.nome}, 'Cliente sem nome')`,
				unidadeAtual: nomeDaUnidade(eAtual, uAtual),
				unidadeNova: sql<
					string | null
				>`case when ${uNova.id} is null then null else ${nomeDaUnidade(eNova, uNova)} end`,
				motivo: solicitacao.motivo,
				solicitante: usuario.nome,
				criadaEm: solicitacao.createdAt,
			})
			.from(solicitacao)
			.innerJoin(negociacao, eq(negociacao.id, solicitacao.negociacaoId))
			.innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
			.innerJoin(uAtual, eq(uAtual.id, negociacao.unidadeId))
			.innerJoin(eAtual, eq(eAtual.id, uAtual.empreendimentoId))
			.leftJoin(uNova, eq(uNova.id, solicitacao.unidadeNovaId))
			.leftJoin(eNova, eq(eNova.id, uNova.empreendimentoId))
			.innerJoin(usuario, eq(usuario.id, solicitacao.solicitanteId))
			.where(
				and(
					eq(solicitacao.estado, 'PENDENTE'),
					inArray(solicitacao.tipo, ['TROCA_DE_UNIDADE', 'CANCELAMENTO']),
					negociacaoId ? eq(solicitacao.negociacaoId, negociacaoId) : undefined,
				),
			)
			.orderBy(asc(solicitacao.createdAt))
			.limit(50) as Promise<DecisaoPendenteLida[]>
	}

	async negociacoes(aba: AbaDeNegociacoes): Promise<ListaDeNegociacoesLida> {
		const [contagem] = (
			await db.execute<ListaDeNegociacoesLida['contagem']>(sql`
				${NEGOCIACOES}
				select
					count(*) filter (where etapa not in ('CANCELADA', 'IMOVEL_ENTREGUE'))::int as "ATIVAS",
					count(*) filter (where etapa not in ('CANCELADA', 'IMOVEL_ENTREGUE') and pedido is not null)::int as "AGUARDANDO_DECISAO",
					count(*) filter (where etapa = 'IMOVEL_ENTREGUE')::int as "CONCLUIDAS",
					count(*) filter (where etapa = 'CANCELADA')::int as "CANCELADAS"
				from neg
			`)
		).rows
		const filtro = {
			ATIVAS: sql`neg.etapa not in ('CANCELADA', 'IMOVEL_ENTREGUE')`,
			AGUARDANDO_DECISAO: sql`neg.etapa not in ('CANCELADA', 'IMOVEL_ENTREGUE') and neg.pedido is not null`,
			CONCLUIDAS: sql`neg.etapa = 'IMOVEL_ENTREGUE'`,
			CANCELADAS: sql`neg.etapa = 'CANCELADA'`,
		}[aba]
		const linhas = await db.execute<LinhaNegociacao>(sql`
			${NEGOCIACOES}
			${LINHA_DA_NEGOCIACAO}
			where ${filtro}
			order by neg.updated_at desc
			limit 50
		`)
		return {
			contagem: contagem as ListaDeNegociacoesLida['contagem'],
			negociacoes: linhas.rows.map(paraNegociacao),
		}
	}

	async detalheDaNegociacao(id: string): Promise<DetalheDaNegociacaoLido | null> {
		const [linha] = (
			await db.execute<LinhaNegociacao & { created_at: string | Date; corretor_id: string }>(sql`
				${NEGOCIACOES}
				${LINHA_DA_NEGOCIACAO}
				where neg.id = ${id}
			`)
		).rows
		if (!linha) return null

		const cliente = await this.detalheDoCliente(linha.cliente_id)
		const [solicitacaoPendente] = await this.decisoesPendentes(id)
		const [uni] = (
			await db.execute<{
				empreendimentoId: string
				empreendimento: string
				bloco: string
				numero: string
				andar: number
				quartos: number
				metragem: string
			}>(sql`
				select e.id as "empreendimentoId", e.nome as empreendimento, u.bloco, u.numero, u.andar, u.quartos, u.metragem::text as metragem
				from negociacao n join unidade u on u.id = n.unidade_id join empreendimento e on e.id = u.empreendimento_id
				where n.id = ${id}
			`)
		).rows
		const negociacaoLida = paraNegociacao(linha)
		return {
			negociacao: { ...negociacaoLida, iniciadaEm: data(linha.created_at) as Date },
			jornada: cliente?.jornada ?? [],
			solicitacao: solicitacaoPendente ?? null,
			unidade: { ...(uni as NonNullable<typeof uni>), desdeEm: data(linha.created_at) as Date },
		}
	}

	async filaDeProcessos(
		agora: Date,
		aba?: AbaDeFinanciamento,
		correspondenteId?: string,
	): Promise<FilaDeProcessosLida> {
		const mes = mesCivil(agora)
		// Recorte do correspondente: contagens, indicadores e lista sobre os processos dele.
		const dele = (processo: SQL) =>
			correspondenteId
				? sql`exists (select 1 from negociacao rn where rn.id = ${processo} and rn.correspondente_id = ${correspondenteId})`
				: sql`true`
		const eventoDele = correspondenteId
			? sql`and entidade_id in (select rp.id from processo_caixa rp join negociacao rn on rn.id = rp.negociacao_id
				where rn.correspondente_id = ${correspondenteId})`
			: sql``
		const abas = Object.entries(ABAS_DE_FINANCIAMENTO) as [AbaDeFinanciamento, string][]
		const [numeros] = (
			await db.execute<Record<string, number>>(sql`
				select
					count(*)::int as "TODOS",
					${sql.join(
						abas.map(
							([nome, etapa]) =>
								sql`count(*) filter (where p.etapa = ${etapa})::int as ${sql.identifier(nome)}`,
						),
						sql`, `,
					)},
					coalesce(round(avg(extract(epoch from (${agora}::timestamptz - p.atualizado_em)) / 86400)
						filter (where p.etapa = 'EM_ANALISE')), 0)::int as "diasMediosEmAnalise",
					(select count(*) from retorno_caixa r join processo_caixa q on q.id = r.processo_id
						where r.resolvido_em is null and q.encerrado_em is null
						and ${dele(sql`q.negociacao_id`)})::int as "retornosSemResolucao",
					(select count(distinct entidade_id) from evento_auditoria
						where entidade = 'processo_caixa' and dados ->> 'etapa' = 'APROVADO'
						and em >= ${mes.inicio} and em < ${mes.fim} ${eventoDele})::int as "aprovadosNoMes",
					(select count(distinct entidade_id) from evento_auditoria
						where entidade = 'processo_caixa' and dados ->> 'etapa' = 'CONTRATO_EMITIDO'
						and em >= ${mes.inicio} and em < ${mes.fim} ${eventoDele})::int as "contratosNoMes"
				from processo_caixa p
				where p.encerrado_em is null and ${dele(sql`p.negociacao_id`)}
			`)
		).rows
		const n = numeros as Record<string, number>

		const filtro = aba ? sql`and p.etapa = ${ABAS_DE_FINANCIAMENTO[aba]}` : sql``
		const linhas = await db.execute<{
			id: string
			cliente: string
			unidade: string
			correspondente: string | null
			protocolo: string | null
			parado_desde: string | Date
			etapa: string
		}>(sql`
			select p.id, coalesce(c.nome, 'Cliente sem nome') as cliente,
				e.nome || ' · ' || u.bloco || ' · ' || u.numero as unidade,
				cor.nome as correspondente, p.protocolo, p.atualizado_em as parado_desde,
				case when exists (
					select 1 from solicitacao s
					where s.negociacao_id = n.id and s.estado = 'PENDENTE' and s.tipo = 'TROCA_DE_UNIDADE'
				) then 'AGUARDANDO_TROCA' else p.etapa::text end as etapa
			from processo_caixa p
			join negociacao n on n.id = p.negociacao_id
			join cliente c on c.id = n.cliente_id
			join unidade u on u.id = n.unidade_id
			join empreendimento e on e.id = u.empreendimento_id
			left join usuario cor on cor.id = n.correspondente_id
			where p.encerrado_em is null ${filtro}
			${correspondenteId ? sql`and n.correspondente_id = ${correspondenteId}` : sql``}
			order by p.atualizado_em asc
			limit 50
		`)

		return {
			indicadores: {
				abertos: n.TODOS ?? 0,
				diasMediosEmAnalise: n.diasMediosEmAnalise ?? 0,
				emPendencia: n.PENDENCIA ?? 0,
				retornosSemResolucao: n.retornosSemResolucao ?? 0,
				aprovadosNoMes: n.aprovadosNoMes ?? 0,
				contratosNoMes: n.contratosNoMes ?? 0,
			},
			contagem: {
				TODOS: n.TODOS ?? 0,
				...(Object.fromEntries(abas.map(([nome]) => [nome, n[nome] ?? 0])) as Record<
					AbaDeFinanciamento,
					number
				>),
			},
			processos: linhas.rows.map(l => ({
				id: l.id,
				cliente: l.cliente,
				unidade: l.unidade,
				correspondente: l.correspondente,
				protocolo: l.protocolo,
				paradoDesdeEm: data(l.parado_desde) as Date,
				etapa: l.etapa,
			})),
		}
	}

	async detalheDoProcesso(id: string): Promise<DetalheDoProcessoLido | null> {
		const [p] = (
			await db.execute<{
				id: string
				protocolo: string | null
				cliente_id: string
				cliente: string
				unidade: string
				correspondente: string | null
				enviado_em: string | Date | null
				etapa: string
				atualizado_em: string | Date
				criado_em: string | Date
			}>(sql`
				select p.id, p.protocolo, c.id as cliente_id, coalesce(c.nome, 'Cliente sem nome') as cliente,
					e.nome || ' · ' || u.bloco || ' · ' || u.numero as unidade,
					cor.nome as correspondente, p.enviado_em, p.etapa, p.atualizado_em, p.criado_em
				from processo_caixa p
				join negociacao n on n.id = p.negociacao_id
				join cliente c on c.id = n.cliente_id
				join unidade u on u.id = n.unidade_id
				join empreendimento e on e.id = u.empreendimento_id
				left join usuario cor on cor.id = n.correspondente_id
				where p.id = ${id}
			`)
		).rows
		if (!p) return null

		const { etapas } = await doCorrespondente.etapasDoProcesso(id, p.etapa, p.criado_em)

		const [sim] = (
			await db.execute<Record<string, string | number | Date>>(sql`
				select s.registrada_em, u.nome as registrada_por, s.valor_unidade::text, s.renda_considerada::text,
					s.entrada::text, s.subsidio::text, s.valor_financiado::text, s.prazo_meses, s.parcela_estimada::text
				from simulacao s join usuario u on u.id = s.registrada_por
				where s.processo_id = ${id}
				order by s.registrada_em desc, s.id desc limit 1
			`)
		).rows

		const documentos = (
			await db.execute<{ tipo: string; situacao: 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO' }>(sql`
				select distinct on (tipo) tipo, situacao from documento
				where cliente_id = ${p.cliente_id} and situacao <> 'ENVIANDO'
				order by tipo, enviado_em desc
			`)
		).rows

		return {
			processo: {
				id: p.id,
				protocolo: p.protocolo,
				cliente: p.cliente,
				unidade: p.unidade,
				correspondente: p.correspondente,
				enviadoEm: data(p.enviado_em),
				etapa: p.etapa,
				naEtapaDesdeEm: data(p.atualizado_em) as Date,
			},
			etapas,
			simulacao: sim
				? {
						registradaEm: data(sim.registrada_em as string) as Date,
						registradaPor: sim.registrada_por as string,
						valorUnidade: sim.valor_unidade as string,
						rendaConsiderada: sim.renda_considerada as string,
						entrada: sim.entrada as string,
						subsidio: sim.subsidio as string,
						valorFinanciado: sim.valor_financiado as string,
						prazoMeses: Number(sim.prazo_meses),
						parcelaEstimada: sim.parcela_estimada as string,
					}
				: null,
			documentos,
		}
	}

	async estoque(agora: Date): Promise<EstoqueLido> {
		const mes = mesCivil(agora)
		const empreendimentos = (
			await db.execute<EstoqueLido['empreendimentos'][number]>(sql`
				select e.id, e.nome, e.publicado,
					count(u.id)::int as unidades,
					count(u.id) filter (where u.estado = 'DISPONIVEL')::int as disponiveis,
					count(u.id) filter (where u.estado = 'EM_NEGOCIACAO')::int as "emNegociacao",
					count(u.id) filter (where u.estado = 'RESERVADA')::int as reservadas,
					count(u.id) filter (where u.estado = 'VENDIDA')::int as vendidas,
					count(u.id) filter (where u.estado = 'BLOQUEADA')::int as bloqueadas
				from empreendimento e left join unidade u on u.empreendimento_id = e.id
				group by e.id order by e.nome
			`)
		).rows
		const [vendidasNoMes] = (
			await db.execute<{ total: number }>(sql`
				select count(distinct unidade_id)::int as total from unidade_historico
				where para = 'VENDIDA' and criado_em >= ${mes.inicio} and criado_em < ${mes.fim}
			`)
		).rows
		const bloqueadas = (
			await db.execute<{ id: string; unidade: string; motivo: string | null; desde: string | Date }>(sql`
				select u.id, e.nome || ' · ' || u.bloco || ' · ' || u.numero as unidade, u.motivo_bloqueio as motivo,
					coalesce(
						(select max(h.criado_em) from unidade_historico h where h.unidade_id = u.id and h.para = 'BLOQUEADA'),
						u.updated_at
					) as desde
				from unidade u join empreendimento e on e.id = u.empreendimento_id
				where u.estado = 'BLOQUEADA'
				order by desde
			`)
		).rows
		const soma = (campo: keyof EstoqueLido['empreendimentos'][number]) =>
			empreendimentos.reduce((total, e) => total + Number(e[campo]), 0)
		return {
			indicadores: {
				unidades: soma('unidades'),
				disponiveis: soma('disponiveis'),
				emNegociacao: soma('emNegociacao'),
				reservadas: soma('reservadas'),
				vendidasNoMes: vendidasNoMes?.total ?? 0,
				vendidasNoTotal: soma('vendidas'),
			},
			empreendimentos,
			bloqueadas: bloqueadas.map(b => ({
				id: b.id,
				unidade: b.unidade,
				motivo: b.motivo,
				desdeEm: data(b.desde) as Date,
			})),
		}
	}

	async unidades(empreendimentoId: string, estado?: EstadoDeUnidade): Promise<UnidadesLidas | null> {
		const [emp] = (
			await db.execute<UnidadesLidas['empreendimento']>(sql`
				select id, nome, publicado from empreendimento where id = ${empreendimentoId}
			`)
		).rows
		if (!emp) return null
		const [contagem] = (
			await db.execute<UnidadesLidas['contagem']>(sql`
				select count(*)::int as "TODAS",
				${sql.join(
					ESTADOS_DE_UNIDADE.map(
						e => sql`count(*) filter (where estado = ${e})::int as ${sql.identifier(e)}`,
					),
					sql`, `,
				)}
				from unidade where empreendimento_id = ${empreendimentoId}
			`)
		).rows
		const linhas = (
			await db.execute<Omit<UnidadesLidas['unidades'][number], 'acao'>>(sql`
				select id, bloco, numero, andar, quartos, metragem::text as metragem, valor::text as valor, estado
				from unidade
				where empreendimento_id = ${empreendimentoId} ${estado ? sql`and estado = ${estado}` : sql``}
				order by bloco, length(numero), numero
			`)
		).rows
		return {
			empreendimento: emp,
			contagem: contagem as UnidadesLidas['contagem'],
			unidades: linhas.map(u => ({
				...u,
				acao: u.estado === 'BLOQUEADA' ? 'LIBERAR' : u.estado === 'VENDIDA' ? null : 'BLOQUEAR',
			})),
		}
	}

	async equipe(agora: Date, aba?: AbaDaEquipe): Promise<EquipeLida> {
		const semana = new Date(agora.getTime() - SEMANA_MS)
		// Carga: carteira para o corretor, processos abertos para o correspondente.
		const PESSOAS = sql`
			with carga as (
				select u.id,
					case
						when u.papel = 'CORRETOR' then (select count(*) from cliente c where c.corretor_id = u.id)
						when u.papel = 'CORRESPONDENTE' then (
							select count(*) from processo_caixa p
							join negociacao n on n.id = p.negociacao_id
							where n.correspondente_id = u.id and p.encerrado_em is null
						)
					end::int as carga
				from usuario u
			),
			pessoas as (
				select u.id, u.nome, u.email, u.papel::text as papel, u.ativo, carga.carga,
					(select max(em) from evento_auditoria e where e.autor_id = u.id) as ultimo_acesso
				from usuario u join carga on carga.id = u.id
			)
		`
		const [numeros] = (
			await db.execute<Record<string, number | string | null>>(sql`
				${PESSOAS}
				select
					count(*) filter (where ativo and papel = 'CORRETOR')::int as "corretoresAtivos",
					count(*) filter (
						where ativo and papel = 'CORRETOR'
						and not exists (select 1 from cliente c where c.corretor_id = pessoas.id and c.created_at >= ${semana})
					)::int as "corretoresSemLeadNaSemana",
					count(*) filter (where ativo and papel = 'CORRESPONDENTE')::int as "correspondentesAtivos",
					coalesce(round(avg(carga) filter (where ativo and papel = 'CORRESPONDENTE')), 0)::int as "cargaMedia",
					(select count(*) from convite where aceito_em is null)::int as "convitesPendentes",
					(select min(created_at) from convite where aceito_em is null) as "conviteMaisAntigo",
					count(*) filter (where ativo and papel = 'CORRETOR')::int as "CORRETORES",
					count(*) filter (where ativo and papel = 'CORRESPONDENTE')::int as "CORRESPONDENTES",
					count(*) filter (where ativo and papel = 'DONO')::int as "ADMINISTRADORES",
					count(*) filter (where not ativo)::int as "DESATIVADOS"
				from pessoas
			`)
		).rows
		const n = numeros as Record<string, number>
		const cargaMedia = Number(n.cargaMedia ?? 0)

		const filtro = {
			CORRETORES: sql`ativo and papel = 'CORRETOR'`,
			CORRESPONDENTES: sql`ativo and papel = 'CORRESPONDENTE'`,
			ADMINISTRADORES: sql`ativo and papel = 'DONO'`,
			DESATIVADOS: sql`not ativo`,
		}
		const linhas = (
			await db.execute<{
				id: string
				nome: string
				email: string
				papel: string
				ativo: boolean
				carga: number | null
				ultimo_acesso: string | Date | null
			}>(sql`
				${PESSOAS}
				select * from pessoas ${aba ? sql`where ${filtro[aba]}` : sql``} order by nome
			`)
		).rows

		const convites =
			aba && aba !== 'CORRETORES' && aba !== 'CORRESPONDENTES' && aba !== 'ADMINISTRADORES'
				? []
				: (
						await db.execute<{ id: string; nome: string; email: string; papel: string }>(sql`
							select id, nome, email, papel from convite
							where aceito_em is null ${aba ? sql`and papel = ${aba === 'CORRETORES' ? 'CORRETOR' : aba === 'CORRESPONDENTES' ? 'CORRESPONDENTE' : 'DONO'}` : sql``}
							order by nome
						`)
					).rows

		const pessoas: EquipeLida['pessoas'] = [
			...linhas.map(l => {
				const sobrecarregado = l.ativo && l.papel === 'CORRESPONDENTE' && (l.carga ?? 0) > cargaMedia
				return {
					id: l.id,
					nome: l.nome,
					email: l.email,
					papel: l.papel,
					carga: l.carga ?? null,
					ultimoAcessoEm: data(l.ultimo_acesso),
					situacao: (!l.ativo
						? 'DESATIVADO'
						: sobrecarregado
							? 'SOBRECARREGADO'
							: 'ATIVO') as EquipeLida['pessoas'][number]['situacao'],
					acoes: !l.ativo
						? (['REATIVAR'] as const)
						: l.papel === 'CORRETOR' || l.papel === 'CORRESPONDENTE'
							? (['REDISTRIBUIR', 'DESATIVAR'] as const)
							: (['PERMISSOES', 'DESATIVAR'] as const),
				}
			}),
			...convites.map(c => ({
				id: c.id,
				nome: c.nome,
				email: c.email,
				papel: c.papel,
				carga: null,
				ultimoAcessoEm: null,
				situacao: 'CONVITE_PENDENTE' as const,
				acoes: ['REENVIAR_CONVITE' as const],
			})),
		].map(p => ({ ...p, acoes: [...p.acoes] }))

		const convitesPendentes = Number(n.convitesPendentes ?? 0)
		return {
			indicadores: {
				corretoresAtivos: Number(n.corretoresAtivos ?? 0),
				corretoresSemLeadNaSemana: Number(n.corretoresSemLeadNaSemana ?? 0),
				correspondentesAtivos: Number(n.correspondentesAtivos ?? 0),
				cargaMediaDoCorrespondente: cargaMedia,
				convitesPendentes,
				conviteMaisAntigoEm: data(numeros?.conviteMaisAntigo as string | null),
			},
			contagem: {
				TODOS:
					Number(n.CORRETORES ?? 0) +
					Number(n.CORRESPONDENTES ?? 0) +
					Number(n.ADMINISTRADORES ?? 0) +
					Number(n.DESATIVADOS ?? 0) +
					convitesPendentes,
				CORRETORES: Number(n.CORRETORES ?? 0),
				CORRESPONDENTES: Number(n.CORRESPONDENTES ?? 0),
				ADMINISTRADORES: Number(n.ADMINISTRADORES ?? 0),
				DESATIVADOS: Number(n.DESATIVADOS ?? 0),
			},
			pessoas,
		}
	}

	async visaoGeralDoCorretor(agora: Date, corretorId: string) {
		return doCorretor.visaoGeralDoCorretor(agora, corretorId)
	}

	async leadsDoCorretor(corretorId: string, estado?: EstadoNaFilaDoCorretor) {
		return doCorretor.leadsDoCorretor(corretorId, estado)
	}

	async carteiraDoCorretor(corretorId: string, aba?: AbaDaCarteiraDoCorretor) {
		return doCorretor.carteiraDoCorretor(corretorId, aba)
	}

	async interessesDoCorretor(corretorId: string, encerrados?: boolean) {
		return doCorretor.interessesDoCorretor(corretorId, encerrados)
	}

	async novaNegociacao(corretorId: string, clienteId: string) {
		return doCorretor.novaNegociacao(corretorId, clienteId)
	}

	/**
	 * B08. O detalhe da negociação é o mesmo da A06 — jornada, pedido pendente e unidade saem de
	 * uma consulta só, e duplicá-la aqui garantiria que as duas divergissem. O que o corretor vê
	 * a mais (o bloco do correspondente e a pendência com ele) vem do módulo dele.
	 */
	async negociacaoDoCorretor(corretorId: string, id: string) {
		if (!(await doCorretor.negociacaoEhDele(corretorId, id))) return null
		const base = await this.detalheDaNegociacao(id)
		if (!base) return null
		const { financiamento, pendencia } = await doCorretor.financiamentoEPendencia(id)
		const { etapa, telefone } = await doCorretor.etapaETelefone(id)
		return { ...base, etapa, telefone, financiamento, pendencia }
	}

	async trilha(filtro: FiltroDaTrilha): Promise<TrilhaLida> {
		const onde = sql`
			e.em >= ${filtro.de} and e.em < ${filtro.ate}
			${filtro.autorId ? sql`and e.autor_id = ${filtro.autorId}` : sql``}
			${filtro.papel ? sql`and e.autor_papel = ${filtro.papel}` : sql``}
		`
		const [total] = (
			await db.execute<{ total: number }>(
				sql`select count(*)::int as total from evento_auditoria e where ${onde}`,
			)
		).rows
		const eventos = (
			await db.execute<{
				id: string
				em: string | Date
				acao: string
				entidade: string
				entidade_id: string
				autor: string | null
				papel: string | null
				cliente: string | null
				dados: Record<string, unknown>
			}>(sql`
				select e.id, e.em, e.acao, e.entidade, e.entidade_id, e.autor_nome as autor, e.autor_papel as papel,
					c.nome as cliente, e.dados
				from evento_auditoria e
				left join cliente c on c.id = e.cliente_id
				where ${onde}
				order by e.em desc
				limit 50
			`)
		).rows
		return {
			total: total?.total ?? 0,
			eventos: eventos.map(e => ({
				id: e.id,
				em: data(e.em) as Date,
				acao: e.acao,
				entidade: e.entidade,
				entidadeId: e.entidade_id,
				autor: e.autor,
				papel: e.papel,
				cliente: e.cliente,
				dados: e.dados,
			})),
		}
	}

	// As telas do correspondente (C01–C07) moram em DrizzleLeiturasDoCorrespondente.ts.
	visaoGeralDoCorrespondente(agora: Date, correspondenteId: string): Promise<VisaoGeralDoCorrespondenteLida> {
		return doCorrespondente.visaoGeralDoCorrespondente(agora, correspondenteId)
	}

	processoDoCorrespondente(
		id: string,
		correspondenteId: string,
	): Promise<ProcessoDoCorrespondenteLido | null> {
		return doCorrespondente.processoDoCorrespondente(id, correspondenteId)
	}

	documentoEmRevisao(id: string, correspondenteId: string): Promise<DocumentoEmRevisaoLido | null> {
		return doCorrespondente.documentoEmRevisao(id, correspondenteId)
	}

	disponibilidade(agora: Date, correspondenteId: string): Promise<DisponibilidadeLida> {
		return doCorrespondente.disponibilidade(agora, correspondenteId)
	}

	filaDePedidosDoTitular(agora: Date, filtro: FiltroDePedidos): Promise<FilaDePedidosLida> {
		return doTitular.filaDePedidosDoTitular(agora, filtro)
	}

	titularesParaPedido(busca: string): Promise<TitularLido[]> {
		return doTitular.titularesParaPedido(busca)
	}

	detalheDoPedidoDoTitular(agora: Date, id: string): Promise<DetalheDoPedidoLido | null> {
		return doTitular.detalheDoPedidoDoTitular(agora, id)
	}
}
