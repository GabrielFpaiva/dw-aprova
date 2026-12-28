import { chaveDaDudaLigada } from '@atendimento/repositories/ChaveDaDuda'
import type { EstadoCivil } from '@cliente/enums'
import { avisoPendente } from '@conducao/repositories'
import { soDaSegundaLeva } from '@documento/objects'
import { DrizzleCarteiraDoCorretor } from '@equipe/repositories/DrizzleCarteiraDoCorretor'
import { DrizzleProcessosDoCorrespondente } from '@equipe/repositories/DrizzleProcessosDoCorrespondente'
import type { EtapaFinanceiro } from '@financeiro/enums'
import { type FiltroDaEsteira, mascararCpf, mascararTelefone, mesCivil } from '@hub/objects'
import { preAprovacaoPendenteSql } from '@negociacao/objects/exigirCreditoLiberado'
import { alvoDescrito, preferenciaDescrita } from '@shared/db/alvoNoSql'
import { db } from '@shared/db/drizzle'
import { cliente } from '@shared/db/drizzle/schema'
import { avisadosPelaGerente } from '@shared/notificacao/regras'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq, type SQL, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import {
	CREDITO_DA_LINHA,
	CREDITO_DO_PROCESSO,
	CTE_DO_PROCESSO_QUE_CONTA,
	ORDEM_DO_PROCESSO_QUE_CONTA,
	PROCESSO_QUE_CONTA,
} from './creditoNaCarteira'
import { anotacoesDaNegociacao } from './DrizzleAnotacoes'
import * as daBusca from './DrizzleBuscaGlobal'
import { conversasDaDuda } from './DrizzleLeituraDaDuda'
import * as daEsteira from './DrizzleLeituraDaEsteira'
import * as dasAbas from './DrizzleLeiturasDasAbas'
import * as doCorrespondente from './DrizzleLeiturasDoCorrespondente'
import * as doCorretor from './DrizzleLeiturasDoCorretor'
import * as doFinanceiro from './DrizzleLeiturasDoFinanceiro'
import * as doGerente from './DrizzleLeiturasDoGerente'
import * as doTitular from './DrizzleLeiturasDoTitular'
import {
	ABAS_DA_CARTEIRA,
	ABAS_DE_FINANCIAMENTO,
	type AbaDaCarteira,
	type AbaDaCarteiraDoCorretor,
	type AbaDaEquipe,
	type AbaDeFinanciamento,
	type AvisoDeDesistenciaLido,
	type BuscaGlobalLida,
	CATEGORIAS_DA_TRILHA,
	type CarteiraLida,
	type ClienteNaCarteiraLido,
	type CreditoNaCarteira,
	type DesempenhoDosCorretoresLido,
	type DestinosDoForcarLidos,
	type DetalheDaNegociacaoLido,
	type DetalheDoClienteLido,
	type DetalheDoPedidoLido,
	type DisponibilidadeLida,
	type DocumentoEmRevisaoLido,
	type EquipeLida,
	ESTADOS_DE_UNIDADE,
	type EstadoDeUnidade,
	type EstadoNaFilaDoCorretor,
	type EsteiraLida,
	type EstoqueLido,
	type EtapaDoCliente,
	type FilaDePedidosLida,
	type FilaDeProcessosLida,
	type FilaDoFinanceiroLida,
	type FiltroDaCarteira,
	type FiltroDaTrilha,
	type FiltroDePedidos,
	type FiltroDosLeadsDoGerente,
	type HistoricoLido,
	type InteresseDoClienteLido,
	type LeadsDoGerenteLidos,
	LeiturasDoHub,
	type ListaDeLeadsDoCorretor,
	type NegociacaoDoCorretorLida,
	type NegociacaoDoGerenteLida,
	type NegociacaoNaListaLida,
	PASSOS_DA_JORNADA,
	PASSOS_OPCIONAIS,
	type PassoLido,
	type PreAnaliseOrfaLida,
	type ProcessoDoCorrespondenteLido,
	type RecorteDaAba,
	type RecorteDaBusca,
	type SituacaoDoEmpreendimento,
	type TitularLido,
	type TriagemDelegadaLida,
	type TrilhaLida,
	type UnidadesLidas,
	type VendaLida,
	type VisaoGeralDoCorrespondenteLida,
	type VisaoGeralDoGerenteLida,
	type VisitaLida,
} from './LeiturasDoHub'
import { lerPagina, POR_PAGINA_DE_LEADS_E_CLIENTES } from './paginacao'

const DIA_MS = 24 * 60 * 60 * 1000
const SEMANA_MS = 7 * DIA_MS

/**
 * Uma linha por cliente, com a etapa comercial já reduzida. A redução, do mais avançado para
 * o menos: imóvel entregue > contrato assinado > pendência na Caixa > financiamento (processo
 * aberto ou etapa de financiamento) > negociação viva > o estado do interesse vivo mais recente
 * > sem negociação. Unidade e correspondente vêm da negociação que decide a etapa; sem ela, do
 * interesse. É compartilhada pela carteira (A03) e pelo detalhe do cliente (A04).
 */
const CARTEIRA = sql`
	with ${CTE_DO_PROCESSO_QUE_CONTA},
	neg as (
		select distinct on (n.cliente_id)
			n.cliente_id, n.etapa, n.unidade_id, n.empreendimento_id, n.preferencia_andar, n.correspondente_id, n.updated_at,
			p.id as processo_id, p.etapa as processo_etapa,
			-- task 72: a etiqueta do crédito, pelo processo que conta (o recusado conta até um novo)
			${CREDITO_DO_PROCESSO} as credito_do_processo
		from negociacao n
		-- Em conformidade encerra o processo, mas segue sendo a etapa do cliente até o contrato.
		left join processo_caixa p on p.negociacao_id = n.id and (p.encerrado_em is null or p.etapa = 'CONFORME')
		left join processo_que_conta pqc on pqc.negociacao_id = n.id
		where n.etapa <> 'CANCELADA'
		order by n.cliente_id, n.created_at desc, p.criado_em desc
	),
	int as (
		select distinct on (i.cliente_id)
			i.cliente_id, i.estado, i.unidade_id, i.empreendimento_id, i.preferencia_andar, i.updated_at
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
			-- o alvo da negociação, ou o do interesse sem ela: a unidade (o de antes) ou o empreendimento com a
			-- preferência de andar (task 93)
			case when neg.cliente_id is null then int.unidade_id else neg.unidade_id end as unidade_id,
			case when neg.cliente_id is null then int.empreendimento_id else neg.empreendimento_id end as empreendimento_id,
			case when neg.cliente_id is null then int.preferencia_andar else neg.preferencia_andar end as preferencia_andar,
			neg.correspondente_id,
			neg.processo_id,
			neg.credito_do_processo,
			greatest(c.updated_at, neg.updated_at, int.updated_at) as atualizado_em,
			case
				when neg.etapa = 'IMOVEL_ENTREGUE' then 'IMOVEL_ENTREGUE'
				when neg.etapa = 'CONTRATO_ASSINADO' then 'CONTRATO_ASSINADO'
				when neg.processo_etapa = 'INCONFORME' then 'INCONFORME'
				when neg.processo_etapa = 'CONFORME' then 'CONFORME'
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
		carteira.id, carteira.nome, carteira.cpf, carteira.etapa, carteira.atualizado_em, carteira.processo_id,
		carteira.telefone as whatsapp, ${CREDITO_DA_LINHA} as credito,
		case when e.id is null then null else ${alvoDescrito('e', 'u', 'carteira')} end as unidade,
		corretor.nome as corretor,
		correspondente.nome as correspondente
	from carteira
	left join unidade u on u.id = carteira.unidade_id
	left join empreendimento e on e.id = carteira.empreendimento_id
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
	processo_id: string | null
	credito: CreditoNaCarteira | null
	whatsapp: string | null
}

const paraCliente = (l: LinhaCarteira): ClienteNaCarteiraLido => ({
	id: l.id,
	nome: l.nome,
	cpf: mascararCpf(l.cpf),
	unidade: l.unidade,
	corretor: l.corretor,
	correspondente: l.correspondente,
	processoId: l.processo_id,
	atualizadoEm: new Date(l.atualizado_em),
	etapa: l.etapa,
	credito: l.credito,
	whatsapp: l.whatsapp,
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
			-- O crédito não aprovado (task 65) encerra o processo e segue sendo a situação da negociação
			-- até um processo novo, como a conformidade até o contrato.
			(select p.etapa from processo_caixa p
				where p.negociacao_id = n.id and ${PROCESSO_QUE_CONTA}
				order by ${ORDEM_DO_PROCESSO_QUE_CONTA} limit 1) as processo_etapa
		from negociacao n
	)
`

/** O aviso de desistência pendente da negociação (task 35), pela regra única de `avisoPendente`. */
async function avisoDeDesistenciaDe(id: string): Promise<AvisoDeDesistenciaLido | null> {
	const { rows } = await db.execute<{ id: string; motivo: string; por: string | null; em: string | Date }>(
		avisoPendente(sql`${id}::uuid`),
	)
	const aviso = rows[0]
	return aviso
		? {
				id: aviso.id,
				motivo: aviso.motivo,
				corretor: aviso.por ?? 'O corretor',
				avisadoEm: new Date(aviso.em),
			}
		: null
}

/** A venda gravada no contrato (task 70), ou nula. O dinheiro sai como o Postgres o guarda. */
async function vendaDaNegociacao(id: string): Promise<VendaLida | null> {
	const [linha] = (
		await db.execute<{
			contrato_assinado_em: string | Date | null
			vgv: string | null
			comissao_percentual: string | null
			comissao: string | null
		}>(sql`
			select contrato_assinado_em, vgv::text as vgv, comissao_percentual::text as comissao_percentual,
				comissao::text as comissao
			from negociacao where id = ${id}
		`)
	).rows
	if (!linha?.vgv || !linha.contrato_assinado_em) return null
	return {
		vgv: linha.vgv,
		contratoAssinadoEm: new Date(linha.contrato_assinado_em),
		comissaoPercentual: linha.comissao_percentual,
		comissao: linha.comissao,
	}
}

const LINHA_DA_NEGOCIACAO = sql`
	select
		neg.id, neg.cliente_id, neg.created_at, neg.updated_at, neg.corretor_id,
		coalesce(c.nome, 'Cliente sem nome') as cliente,
		${alvoDescrito('e', 'u', 'neg')} as unidade,
		-- depois do contrato, o valor da negociação é o VGV congelado (task 70), não o preço de hoje; sem
		-- unidade (task 93), o valor do empreendimento
		coalesce(neg.vgv, u.valor, e.valor)::text as valor,
		corretor.nome as corretor,
		case
			when neg.pedido = 'TROCA_DE_UNIDADE' then 'TROCA_SOLICITADA'
			when neg.pedido = 'CANCELAMENTO' then 'CANCELAMENTO_SOLICITADO'
			when neg.etapa = 'CANCELADA' then 'CANCELADA'
			when neg.etapa = 'IMOVEL_ENTREGUE' then 'ENTREGUE'
			when neg.etapa = 'CONTRATO_ASSINADO' then 'CONTRATO_ASSINADO'
			when neg.processo_etapa = 'CREDITO_NAO_APROVADO' then 'CREDITO_NAO_APROVADO'
			when neg.processo_etapa = 'INCONFORME' then 'INCONFORME'
			when neg.processo_etapa = 'CONFORME' then 'CONFORME'
			when neg.processo_etapa = 'AGUARDANDO_ASSINATURA' then 'AGUARDANDO_ASSINATURA'
			-- o crédito aprovado (task 65) espera a simulação: a aba "Simulação" da A07 junta os dois
			when neg.processo_etapa in ('ANALISE_CREDITO', 'SIMULACAO') then 'SIMULACAO'
			when neg.processo_etapa = 'DOCUMENTOS_RECEBIDOS' then 'DOCUMENTOS'
			when neg.processo_etapa is not null or neg.etapa = 'FINANCIAMENTO_EM_ANDAMENTO' then 'FINANCIAMENTO'
			else 'INICIADA'
		end as situacao
	from neg
	join cliente c on c.id = neg.cliente_id
	left join unidade u on u.id = neg.unidade_id
	join empreendimento e on e.id = neg.empreendimento_id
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

/** O complemento que a jornada dá a cada etapa do processo de financiamento. */
const TEXTO_DA_ETAPA_BANCARIA: Record<string, string> = {
	DOCUMENTOS_RECEBIDOS: 'documentos recebidos',
	ANALISE_CREDITO: 'crédito aprovado',
	CREDITO_NAO_APROVADO: 'crédito não aprovado',
	SIMULACAO: 'simulação',
	AGUARDANDO_ASSINATURA: 'aguardando assinatura',
	DOCUMENTACAO_ENVIADA: 'documentação enviada',
	EM_ANALISE: 'em análise',
	INCONFORME: 'não está em conformidade',
	CONFORME: 'em conformidade',
	CANCELADO: 'cancelado',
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

/** A etapa que a gerente levou no "Avançar para…" (pedido da Jhulyenne, 21/12), como a jornada a mostra. */
const FEITO_POR_FORA = 'feito por fora, registrado pela gerente'

@injectable()
export class DrizzleLeiturasDoHub extends LeiturasDoHub {
	visaoGeralDoGerente(agora: Date): Promise<VisaoGeralDoGerenteLida> {
		return doGerente.visaoGeralDoGerente(() => this.filaDePedidosDoTitular(agora, {}))
	}

	leadsDoGerente(
		agora: Date,
		filtro: FiltroDosLeadsDoGerente,
		gerenteId: string,
	): Promise<LeadsDoGerenteLidos> {
		return doGerente.leadsDoGerente(agora, filtro, gerenteId)
	}

	desempenhoDosCorretores(mes: string): Promise<DesempenhoDosCorretoresLido> {
		return doGerente.desempenhoDosCorretores(mes)
	}

	async dudaDoGerente() {
		const [conversas, ligada] = await Promise.all([conversasDaDuda(), chaveDaDudaLigada()])
		return { conversas, ligada }
	}

	esteira(agora: Date, mes: string, filtro: FiltroDaEsteira, gerenteId: string): Promise<EsteiraLida> {
		return daEsteira.esteira(agora, mes, filtro, gerenteId)
	}

	triagensDoCorrespondente(correspondenteId: string): Promise<TriagemDelegadaLida[]> {
		return doGerente.triagensDoCorrespondente(correspondenteId)
	}

	async carteira({
		aba,
		correspondenteId,
		corretorId,
		busca,
		credito,
		pagina = 1,
	}: FiltroDaCarteira): Promise<CarteiraLida> {
		const abas = Object.entries(ABAS_DA_CARTEIRA) as [AbaDaCarteira, readonly string[]][]
		/**
		 * O recorte do correspondente é a negociação que decide a etapa — a mesma de onde sai a
		 * coluna "correspondente". Cliente cuja negociação dele foi cancelada não é mais dele.
		 */
		const doCorrespondente = correspondenteId
			? sql`carteira.correspondente_id = ${correspondenteId}`
			: sql`true`
		const doCorretorEscolhido = corretorId ? sql`and carteira.corretor_id = ${corretorId}` : sql``
		// task 72: o crédito recorta como o corretor — a lista e a contagem das abas
		const doCredito = credito ? sql`and ${CREDITO_DA_LINHA} = ${credito}` : sql``
		const recorte = sql`${doCorrespondente} ${doCorretorEscolhido} ${doCredito}`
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
		const filtro = sql`where ${recorte}
			${aba ? sql`and carteira.etapa in (${lista(ABAS_DA_CARTEIRA[aba])})` : sql``}
			${doCorretor.filtroDaBusca(busca)}`
		// task 42: a página, com o total do recorte (a busca inclusive) e o desempate por id
		const lida = await lerPagina<LinhaCarteira>(
			sql`${CARTEIRA} ${LINHA_DA_CARTEIRA} ${filtro}`,
			sql`order by carteira.atualizado_em desc, carteira.id`,
			pagina,
			POR_PAGINA_DE_LEADS_E_CLIENTES,
		)
		// As opções do seletor saem do recorte do papel, não do filtro: dá para trocar de corretor.
		const corretores = await db.execute<{ id: string; nome: string }>(sql`
			${CARTEIRA}
			select distinct u.id, u.nome
			from carteira join usuario u on u.id = carteira.corretor_id
			where ${doCorrespondente}
			order by u.nome, u.id
		`)
		return {
			contagem: contagens.rows[0] as CarteiraLida['contagem'],
			corretores: corretores.rows,
			clientes: lida.linhas.map(paraCliente),
			pagina: lida.pagina,
		}
	}

	async clienteIdPorCpf(cpf: string): Promise<string | null> {
		const [linha] = await db.select({ id: cliente.id }).from(cliente).where(eq(cliente.cpf, cpf))
		return linha?.id ?? null
	}

	async detalheDoCliente(
		id: string,
		corretorId?: string,
		travaDoApp = false,
		// Só o cabeçalho da negociação (A06/B08) passa `false`: usa a jornada e descarta a órfã (review da 106.5)
		lerAOrfa = true,
	): Promise<DetalheDoClienteLido | null> {
		const [base] = (
			await db.execute<{
				id: string
				nome: string
				cpf: string
				telefone: string | null
				created_at: Date
				etapa: string
				unidade_id: string | null
				empreendimento_id: string | null
				preferencia_andar: string | null
				corretor_id: string | null
				credito_pendente: boolean
				pre_aprovacao_pendente: boolean
				estado_civil: string | null
				primeiro_imovel: boolean | null
				tem_email: boolean
			}>(sql`
				${CARTEIRA}
				select id, nome, cpf, telefone, created_at, etapa, unidade_id, empreendimento_id, preferencia_andar, corretor_id,
					(select c.estado_civil::text from cliente c where c.id = carteira.id) as estado_civil,
					(select c.primeiro_imovel from cliente c where c.id = carteira.id) as primeiro_imovel,
					(select c.email is not null from cliente c where c.id = carteira.id) as tem_email,
					(
						-- a jornada bloqueada pelo bureau antes da task 58; a CPF_INFORMADO não trava mais, e o
						-- lead vivo também não, desde a task 60 (exigirCreditoLiberado); desde a frente 4 da task 29,
						-- também a pré-aprovação do app, com a identidade ligada
						exists (
							select 1 from jornada j
							where j.cliente_id = carteira.id and j.estado = 'BLOQUEADO_CORRETOR'
						) or ${preAprovacaoPendenteSql('carteira.id', travaDoApp)}
					) as credito_pendente,
					${preAprovacaoPendenteSql('carteira.id', travaDoApp)} as pre_aprovacao_pendente
				from carteira
				where id = ${id} ${corretorId ? sql`and corretor_id = ${corretorId}` : sql``}
			`)
		).rows
		if (!base) return null

		// Todos os interesses, sem corte, na mesma ida ao banco da contagem: o usecase deriva o vivo único (task 106.4) e a
		// contagem de interesses é o número dessas linhas. O alcance é o da `base` acima, que já recusou o cliente fora
		// da carteira de quem lê.
		const [lidoDaContagem] = (
			await db.execute<
				Omit<DetalheDoClienteLido['contagem'], 'documentos' | 'interesses'> & {
					interessesParaDerivar: DetalheDoClienteLido['interessesParaDerivar']
				}
			>(sql`
				select
					(select coalesce(json_agg(json_build_object(
						'id', i.id, 'empreendimentoId', i.empreendimento_id,
						'preferenciaAndar', i.preferencia_andar::text, 'estado', i.estado::text
					)), '[]'::json) from interesse i where i.cliente_id = ${id}) as "interessesParaDerivar",
					(select count(*) from visita where cliente_id = ${id})::int as visitas,
					(select count(*) from evento_auditoria ev where ev.cliente_id = ${id} ${corretorId ? dasAbas.historicoVisivelAoCorretor('ev') : sql``})::int as historico
			`)
		).rows
		const interessesParaDerivar = lidoDaContagem?.interessesParaDerivar ?? []
		const contagem = lidoDaContagem && {
			interesses: interessesParaDerivar.length,
			visitas: lidoDaContagem.visitas,
			historico: lidoDaContagem.historico,
			// como a aba lista, para quem lê: o corretor não vê a negociação anterior (task 54)
			documentos: await dasAbas.documentosNaAba(id, !corretorId),
		}

		// A negociação que conta: a mais recente que não foi cancelada.
		const [neg] = (
			await db.execute<{
				id: string
				created_at: Date
				etapa: string
				unidade_id: string
				corretor_id: string
				correspondente: string | null
				processo_em: Date | null
				processo_etapa: string | null
			}>(sql`
				select n.id, n.created_at, n.corretor_id, n.etapa, n.unidade_id, cor.nome as correspondente,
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
				financiamento_por_fora: boolean
				contrato_por_fora: boolean
			}>(sql`
				with primeiro_interesse as (
					select i.created_at, ${alvoDescrito('e', 'u', 'i')} as unidade
					from interesse i left join unidade u on u.id = i.unidade_id join empreendimento e on e.id = i.empreendimento_id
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
					-- a unidade (o evento de antes) ou a preferência de andar (task 93)
					select ev.em, coalesce(u.bloco || ' · ' || u.numero, ${sql.raw(preferenciaDescrita("(ev.dados ->> 'preferenciaAndar')"))}) as unidade
					from evento_auditoria ev left join unidade u on u.id::text = ev.dados ->> 'unidadeId'
					where ev.cliente_id = ${id} and ev.acao in ('avancar_interesse', 'abrir_negociacao_direta') and ev.dados ->> 'estado' = 'UNIDADE_ESCOLHIDA'
					order by ev.em limit 1
				),
				etapa as (
					select dados ->> 'para' as para, min(em) as em from evento_auditoria
					where cliente_id = ${id} and acao = 'avancar_etapa' group by dados ->> 'para'
				),
				-- o "Avançar para…" da gerente (21/12): o destino e as etapas puladas, feitas por fora. Só os da negociação
				-- que conta, e só os de depois da última volta dela, que os desfez (revisão da #441: a marca ficava depois
				-- da volta, e pelo cliente passava a outra negociação)
				forcada as (
					select dados ->> 'para' as para, dados -> 'puladas' as puladas from evento_auditoria f
					where ${neg ? sql`f.entidade = 'negociacao' and f.entidade_id = ${neg.id}` : sql`false`}
						and f.acao = 'forcar_etapa' and f.dados ->> 'direcao' = 'AVANCAR'
						and not exists (
							select 1 from evento_auditoria v
							where v.entidade = f.entidade and v.entidade_id = f.entidade_id and v.acao = 'forcar_etapa'
								and v.dados ->> 'direcao' = 'VOLTAR' and (v.em, v.id) > (f.em, f.id)
						)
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
					(select em from etapa where para = 'IMOVEL_ENTREGUE') as entrega_em,
					exists (select 1 from forcada where para = 'FINANCIAMENTO_EM_ANDAMENTO' or puladas ? 'FINANCIAMENTO_EM_ANDAMENTO') as financiamento_por_fora,
					exists (select 1 from forcada where para = 'CONTRATO_ASSINADO') as contrato_por_fora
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
					? [
							TEXTO_DA_ETAPA_BANCARIA[neg.processo_etapa] ?? neg.processo_etapa,
							neg.correspondente,
							m.financiamento_por_fora ? FEITO_POR_FORA : null,
						]
							.filter(Boolean)
							.join(' · ')
					: m.financiamento_por_fora
						? FEITO_POR_FORA
						: null,
				alcancou: !!neg?.processo_em || neg?.etapa === 'FINANCIAMENTO_EM_ANDAMENTO',
			},
			CONTRATO_ASSINADO: {
				em: m.contrato_em,
				detalhe: m.contrato_por_fora ? FEITO_POR_FORA : null,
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
		/**
		 * Contato e visita são opcionais desde 28/09 (negociação aberta direto do cliente): pulados,
		 * não aparecem como feitos só por estarem antes do último passo alcançado.
		 */
		const pulado = (passo: (typeof PASSOS_DA_JORNADA)[number], i: number) =>
			i < ultimo && PASSOS_OPCIONAIS.has(passo) && !alcancado[passo].alcancou
		const jornada: PassoLido[] = PASSOS_DA_JORNADA.map((passo, i) => ({
			passo,
			estado: pulado(passo, i)
				? 'futuro'
				: i < ultimo || (i === ultimo && i === fim)
					? 'feito'
					: i === ultimo
						? 'atual'
						: 'futuro',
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
		 *
		 * O valor é o VGV congelado quando a negociação que conta já assinou o contrato (task 70; review
		 * da #188): o preço de hoje da unidade não é o da venda. Antes do contrato, o da unidade.
		 */
		const [uni] = base.unidade_id
			? (
					await db.execute<NonNullable<DetalheDoClienteLido['unidade']>>(sql`
						select e.id as "empreendimentoId", e.nome as empreendimento, null as "preferenciaAndar",
							u.bloco, u.numero, u.andar, u.quartos, u.metragem::text as metragem,
							coalesce(
								(select n.vgv from negociacao n where n.id = ${neg?.id ?? null} and n.unidade_id = u.id),
								u.valor
							)::text as valor,
							u.estado
						from unidade u join empreendimento e on e.id = u.empreendimento_id where u.id = ${base.unidade_id}
					`)
				).rows
			: base.empreendimento_id
				? /**
					 * Sem unidade (task 93): o empreendimento, a preferência de andar e o valor do prédio (o VGV
					 * depois do contrato). Os campos da unidade ficam nulos.
					 */
					(
						await db.execute<NonNullable<DetalheDoClienteLido['unidade']>>(sql`
							select e.id as "empreendimentoId", e.nome as empreendimento,
								${base.preferencia_andar}::text as "preferenciaAndar",
								null as bloco, null as numero, null::int as andar, null::int as quartos, null as metragem,
								coalesce((select n.vgv from negociacao n where n.id = ${neg?.id ?? null}), e.valor)::text as valor,
								null as estado
							from empreendimento e where e.id = ${base.empreendimento_id}
						`)
					).rows
				: []

		const abreAB08 = (corretorDaNegociacao: string) =>
			corretorId === undefined || corretorDaNegociacao === base.corretor_id
		// A que conta, mas do corretor antigo (a entregue fica com ele na troca de carteira): quem lê não a abre
		const [deOutro] =
			neg && !abreAB08(neg.corretor_id)
				? (
						await db.execute<{ unidade: string }>(sql`
							select ${alvoDescrito('e', 'u', 'n')} as unidade
							from negociacao n
							left join unidade u on u.id = n.unidade_id
							join empreendimento e on e.id = n.empreendimento_id
							where n.id = ${neg.id}
						`)
					).rows
				: []
		// Sem a que conta, a cancelada mais recente: as abas não dizem "ainda não tem" a quem teve (task 44)
		const [cancelada] = neg
			? []
			: (
					await db.execute<{
						id: string
						corretor_id: string
						unidade: string
						cancelada_em: string | Date
					}>(sql`
						select n.id, n.corretor_id, ${alvoDescrito('e', 'u', 'n')} as unidade,
							coalesce(n.encerrada_em, n.updated_at) as cancelada_em
						from negociacao n
						left join unidade u on u.id = n.unidade_id
						join empreendimento e on e.id = n.empreendimento_id
						where n.cliente_id = ${id} and n.etapa = 'CANCELADA'
						order by coalesce(n.encerrada_em, n.updated_at) desc, n.id desc
						limit 1
					`)
				).rows

		// A órfã (task 106.5, E-3b): só o Gerente atribui, então o corretor (`corretorId`) não a lê
		const [orfa] =
			corretorId || !lerAOrfa
				? []
				: (
						await db.execute<{ id: string }>(sql`
						select id from pre_analise
						where cliente_id = ${id} and encerrada_em is null and correspondente_id is null
					`)
					).rows
		const preAnaliseOrfa: PreAnaliseOrfaLida | null = orfa
			? {
					id: orfa.id,
					// os ativos com o papel, a régua da recusa da atribuição; o indisponível também
					correspondentes: (
						await db.execute<PreAnaliseOrfaLida['correspondentes'][number]>(sql`
							select id, nome, disponivel from usuario
							where ativo and papel = 'CORRESPONDENTE'
							order by nome, id
						`)
					).rows,
				}
			: null

		return {
			cliente: {
				id: base.id,
				nome: base.nome,
				cpf: mascararCpf(base.cpf),
				telefone: mascararTelefone(base.telefone),
				telefoneCompleto: base.telefone,
				temEmail: base.tem_email,
				estadoCivil: base.estado_civil as EstadoCivil | null,
				primeiroImovel: base.primeiro_imovel,
				desdeEm: new Date(base.created_at),
				etapa: base.etapa as DetalheDoClienteLido['cliente']['etapa'],
				creditoPendente: base.credito_pendente,
				preAprovacaoPendente: base.pre_aprovacao_pendente,
			},
			contagem: contagem as DetalheDoClienteLido['contagem'],
			interessesParaDerivar,
			jornada,
			responsaveis,
			unidade: uni ?? null,
			// Para o corretor, só a que ele abre: a B08 autoriza pelo corretor da negociação, e a entregue
			// antes de uma troca de carteira segue com o corretor antigo (review do Codex na #109). O Gerente
			// lê pela A06, que não recorta por carteira: para ele, qualquer uma conta.
			negociacaoId: neg && abreAB08(neg.corretor_id) ? neg.id : null,
			negociacaoCancelada: cancelada
				? {
						id: abreAB08(cancelada.corretor_id) ? cancelada.id : null,
						unidade: cancelada.unidade,
						canceladaEm: new Date(cancelada.cancelada_em),
					}
				: null,
			negociacaoDeOutroCorretor: deOutro ? { unidade: deOutro.unidade } : null,
			preAnaliseOrfa,
		}
	}

	/**
	 * A06 do Gerente: a negociação com o que o correspondente registrou, de qualquer carteira. É a mesma
	 * leitura da B08 sem o telefone — o Gerente vê, não opera (decisão 11) —, e as duas saem de
	 * `negociacaoCompleta` para não divergirem.
	 */
	async detalheDaNegociacao(id: string): Promise<NegociacaoDoGerenteLida | null> {
		const lida = await this.negociacaoCompleta(id)
		if (!lida) return null
		const { telefone: _telefone, ...semTelefone } = lida
		return {
			...semTelefone,
			acoes: doCorretor.acoesDoGerente(
				lida.etapa,
				lida.financiamento?.etapa ?? null,
				lida.financeiro?.etapa ?? null,
			),
			venda: await vendaDaNegociacao(id),
			avisoDeDesistencia: lida.etapa === 'CONTRATO_ASSINADO' ? await avisoDeDesistenciaDe(id) : null,
		}
	}

	private async negociacaoCompleta(
		id: string,
	): Promise<Omit<NegociacaoDoCorretorLida, 'contagem' | 'acoes' | 'desistenciaAvisada'> | null> {
		const base = await this.cabecalhoDaNegociacao(id)
		if (!base) return null
		const { financiamento, pendencia } = await doCorretor.financiamentoEPendencia(id)
		const { etapa, telefone } = await doCorretor.etapaETelefone(id)
		const documentacaoQueFalta = await doCorretor.documentacaoQueFalta(id)
		const anotacoes = await anotacoesDaNegociacao(id)
		const financeiro = await doFinanceiro.financeiroDaNegociacao(id)
		return {
			...base,
			etapa,
			telefone,
			financiamento,
			pendencia,
			documentacaoQueFalta,
			faltaSoASegundaLeva: soDaSegundaLeva(documentacaoQueFalta),
			anotacoes,
			financeiro,
		}
	}

	/** Cabeçalho, jornada e unidade: o que a A06 e a B08 mostram igual. */
	private async cabecalhoDaNegociacao(id: string): Promise<DetalheDaNegociacaoLido | null> {
		const [linha] = (
			await db.execute<LinhaNegociacao & { created_at: string | Date; corretor_id: string }>(sql`
				${NEGOCIACOES}
				${LINHA_DA_NEGOCIACAO}
				where neg.id = ${id}
			`)
		).rows
		if (!linha) return null

		const cliente = await this.detalheDoCliente(linha.cliente_id, undefined, false, false)
		const [uni] = (
			await db.execute<Omit<DetalheDaNegociacaoLido['unidade'], 'desdeEm'>>(sql`
				-- sem unidade (task 93), os campos dela ficam nulos e vale a preferência de andar
				select e.id as "empreendimentoId", e.nome as empreendimento, n.preferencia_andar::text as "preferenciaAndar",
					u.bloco, u.numero, u.andar, u.quartos, u.metragem::text as metragem
				from negociacao n left join unidade u on u.id = n.unidade_id join empreendimento e on e.id = n.empreendimento_id
				where n.id = ${id}
			`)
		).rows
		const negociacaoLida = paraNegociacao(linha)
		return {
			negociacao: { ...negociacaoLida, iniciadaEm: data(linha.created_at) as Date },
			jornada: cliente?.jornada ?? [],
			unidade: { ...(uni as NonNullable<typeof uni>), desdeEm: data(linha.created_at) as Date },
		}
	}

	async filaDeProcessos(
		agora: Date,
		correspondenteId: string | undefined,
		aba?: AbaDeFinanciamento,
		busca?: string,
		pagina = 1,
	): Promise<FilaDeProcessosLida> {
		const mes = mesCivil(agora)
		// Com o correspondente, só os processos dele: contagens, indicadores e lista. Sem, os de todos.
		const dele = (processo: SQL) =>
			correspondenteId
				? sql`exists (select 1 from negociacao rn where rn.id = ${processo} and rn.correspondente_id = ${correspondenteId})`
				: sql`true`
		const eventoDele = correspondenteId
			? sql`and entidade_id in (select rp.id from processo_caixa rp join negociacao rn on rn.id = rp.negociacao_id
				where rn.correspondente_id = ${correspondenteId})`
			: sql``
		const abas = Object.entries(ABAS_DE_FINANCIAMENTO) as [AbaDeFinanciamento, readonly string[]][]
		const [numeros] = (
			await db.execute<Record<string, number>>(sql`
				select
					count(*)::int as "TODOS",
					${sql.join(
						abas.map(
							([nome, etapas]) =>
								sql`count(*) filter (where p.etapa in (${lista(etapas)}))::int as ${sql.identifier(nome)}`,
						),
						sql`, `,
					)},
					coalesce(round(avg(extract(epoch from (${agora}::timestamptz - p.atualizado_em)) / 86400)
						filter (where p.etapa = 'EM_ANALISE')), 0)::int as "diasMediosEmAnalise",
					(select count(*) from retorno_caixa r join processo_caixa q on q.id = r.processo_id
						where r.abre_pendencia and r.resolvido_em is null and q.encerrado_em is null
						and ${dele(sql`q.negociacao_id`)})::int as "pendenciasAbertas",
					-- a primeira chegada à conformidade: o contrato e outros eventos depois dela repetem a etapa na trilha
					-- (segunda revisão da #441), e contariam o processo de novo no mês em que acontecem
					(select count(*) from (
						select min(em) as em from evento_auditoria
						where entidade = 'processo_caixa' and dados ->> 'etapa' = 'CONFORME' ${eventoDele}
						group by entidade_id
					) primeira where primeira.em >= ${mes.inicio} and primeira.em < ${mes.fim})::int as "conformesNoMes",
					(select count(distinct entidade_id) from evento_auditoria
						where entidade = 'processo_caixa' and acao = 'registrar_contrato_assinado'
						and em >= ${mes.inicio} and em < ${mes.fim} ${eventoDele})::int as "contratosNoMes"
				from processo_caixa p
				where p.encerrado_em is null and ${dele(sql`p.negociacao_id`)}
			`)
		).rows
		const n = numeros as Record<string, number>

		const texto = busca?.trim()
		const filtro = sql`${aba ? sql`and p.etapa in (${lista(ABAS_DE_FINANCIAMENTO[aba])})` : sql``}
			${texto ? sql`and (c.nome ilike ${doCorretor.trecho(texto)} or p.protocolo ilike ${doCorretor.trecho(texto)})` : sql``}`
		// task 42: a página, com o total do recorte (aba e busca) e o desempate por id
		const lida = await lerPagina<{
			id: string
			cliente: string
			unidade: string
			correspondente: string | null
			protocolo: string | null
			parado_desde: string | Date
			etapa: string
			cliente_whatsapp: string | null
		}>(
			sql`
			select p.id, coalesce(c.nome, 'Cliente sem nome') as cliente, c.telefone as cliente_whatsapp,
				${alvoDescrito('e', 'u', 'n')} as unidade,
				cor.nome as correspondente, p.protocolo, p.atualizado_em as parado_desde,
				case when exists (
					select 1 from solicitacao s
					where s.negociacao_id = n.id and s.estado = 'PENDENTE' and s.tipo = 'TROCA_DE_UNIDADE'
				) then 'AGUARDANDO_TROCA' else p.etapa::text end as etapa
			from processo_caixa p
			join negociacao n on n.id = p.negociacao_id
			join cliente c on c.id = n.cliente_id
			left join unidade u on u.id = n.unidade_id
			join empreendimento e on e.id = n.empreendimento_id
			left join usuario cor on cor.id = n.correspondente_id
			where p.encerrado_em is null ${filtro}
			${correspondenteId ? sql`and n.correspondente_id = ${correspondenteId}` : sql``}`,
			sql`order by p.atualizado_em asc, p.id`,
			pagina,
		)

		return {
			indicadores: {
				abertos: n.TODOS ?? 0,
				diasMediosEmAnalise: n.diasMediosEmAnalise ?? 0,
				emPendencia: n.INCONFORME ?? 0,
				pendenciasAbertas: n.pendenciasAbertas ?? 0,
				conformesNoMes: n.conformesNoMes ?? 0,
				contratosNoMes: n.contratosNoMes ?? 0,
			},
			contagem: {
				TODOS: n.TODOS ?? 0,
				...(Object.fromEntries(abas.map(([nome]) => [nome, n[nome] ?? 0])) as Record<
					AbaDeFinanciamento,
					number
				>),
			},
			pagina: lida.pagina,
			processos: lida.linhas.map(l => ({
				id: l.id,
				cliente: l.cliente,
				unidade: l.unidade,
				correspondente: l.correspondente,
				protocolo: l.protocolo,
				paradoDesdeEm: data(l.parado_desde) as Date,
				etapa: l.etapa,
				clienteWhatsapp: l.cliente_whatsapp,
			})),
		}
	}

	async estoque(
		agora: Date,
		soPublicados = false,
		situacao?: SituacaoDoEmpreendimento,
	): Promise<EstoqueLido> {
		const mes = mesCivil(agora)
		// O corretor só vê o que está à venda: o pré-lançamento some dos cartões e dos números.
		const visivel = soPublicados ? sql`e.publicado` : sql`true`
		const empreendimentos = (
			await db.execute<EstoqueLido['empreendimentos'][number]>(sql`
				select e.id, e.nome, e.publicado, e.galeria, e.valor::text as valor,
					count(u.id)::int as unidades,
					count(u.id) filter (where u.estado = 'DISPONIVEL')::int as disponiveis,
					count(u.id) filter (where u.estado = 'EM_NEGOCIACAO')::int as "emNegociacao",
					count(u.id) filter (where u.estado = 'RESERVADA')::int as reservadas,
					count(u.id) filter (where u.estado = 'VENDIDA')::int as vendidas,
					count(u.id) filter (where u.estado = 'BLOQUEADA')::int as bloqueadas
				from empreendimento e left join unidade u on u.empreendimento_id = e.id
				where ${visivel}
				group by e.id order by e.nome
			`)
		).rows
		const [vendidasNoMes] = (
			await db.execute<{ total: number }>(sql`
				select count(distinct h.unidade_id)::int as total from unidade_historico h
					join unidade u on u.id = h.unidade_id join empreendimento e on e.id = u.empreendimento_id
				where h.para = 'VENDIDA' and h.criado_em >= ${mes.inicio} and h.criado_em < ${mes.fim} and ${visivel}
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
				where u.estado = 'BLOQUEADA' and ${visivel}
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
			// Os indicadores somam o estoque inteiro; a situação recorta só a tabela da A09.
			empreendimentos: situacao
				? empreendimentos.filter(e => e.publicado === (situacao === 'PUBLICADO'))
				: empreendimentos,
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
				// A `Unidade` só bloqueia a partir de DISPONIVEL: em negociação ou reservada, cancela-se antes.
				acao: u.estado === 'BLOQUEADA' ? 'LIBERAR' : u.estado === 'DISPONIVEL' ? 'BLOQUEAR' : null,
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
						when u.papel in ('CORRETOR', 'GERENTE', 'DONO') then (select count(*) from cliente c where c.corretor_id = u.id)
						when u.papel = 'CORRESPONDENTE' then (
							select count(*) from processo_caixa p
							join negociacao n on n.id = p.negociacao_id
							where n.correspondente_id = u.id and p.encerrado_em is null
						)
					end::int as carga
				from usuario u
			),
			pessoas as (
				-- Task 59: a linha do Gerente ainda DONO (antes da 0048) conta e aparece como Gerente.
				select u.id, u.nome, u.email, u.whatsapp,
					(case when u.papel = 'DONO' then 'GERENTE' else u.papel::text end) as papel, u.ativo, carga.carga,
					(select max(em) from evento_auditoria e where e.autor_id = u.id) as ultima_atividade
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
					count(*) filter (where ativo and papel = 'GERENTE')::int as "ADMINISTRADORES",
					count(*) filter (where ativo and papel = 'FINANCEIRO')::int as "FINANCEIRO",
					count(*) filter (where not ativo)::int as "DESATIVADOS",
					-- "Todos" é a lista sem filtro: todo usuário, de qualquer papel (FINANCEIRO incluído).
					count(*)::int as "TODOS"
				from pessoas
			`)
		).rows
		const n = numeros as Record<string, number>
		const cargaMedia = Number(n.cargaMedia ?? 0)

		const filtro = {
			CORRETORES: sql`ativo and papel = 'CORRETOR'`,
			CORRESPONDENTES: sql`ativo and papel = 'CORRESPONDENTE'`,
			ADMINISTRADORES: sql`ativo and papel = 'GERENTE'`,
			FINANCEIRO: sql`ativo and papel = 'FINANCEIRO'`,
			DESATIVADOS: sql`not ativo`,
		}
		/** Papel do convite pendente que cada aba mostra; aba fora do mapa não lista convite. */
		const papelDoConvite: Partial<Record<AbaDaEquipe, string>> = {
			CORRETORES: 'CORRETOR',
			CORRESPONDENTES: 'CORRESPONDENTE',
			ADMINISTRADORES: 'GERENTE',
			FINANCEIRO: 'FINANCEIRO',
		}
		const linhas = (
			await db.execute<{
				id: string
				nome: string
				email: string
				papel: string
				ativo: boolean
				carga: number | null
				ultima_atividade: string | Date | null
				whatsapp: string | null
			}>(sql`
				${PESSOAS}
				select * from pessoas ${aba ? sql`where ${filtro[aba]}` : sql``} order by nome
			`)
		).rows

		const convites =
			aba && !papelDoConvite[aba]
				? []
				: (
						await db.execute<{ id: string; nome: string; email: string; papel: string }>(sql`
							select * from (
								select id, nome, email,
									(case when papel = 'DONO' then 'GERENTE' else papel end) as papel
								from convite where aceito_em is null
							) c
							${aba ? sql`where papel = ${papelDoConvite[aba]}` : sql``}
							order by nome
						`)
					).rows

		/**
		 * O que cada um tem a passar adiante, pela régua da transferência (task 26, review da #256), e não pela
		 * `carga` da linha: a carteira inteira do corretor (`CarteiraDoCorretor.tamanhosPorCorretor`, a mesma
		 * do `TransferirCarteira`) e as negociações abertas do correspondente (`contarAbertosPorCorrespondente`,
		 * a mesma do `listarAbertosDe` que o "Redistribuir" move). Sem nada, a linha não oferece o botão.
		 */
		const ativosDo = (papel: string) => linhas.filter(l => l.ativo && l.papel === papel).map(l => l.id)
		// a gerente também carrega carteira (task 118): a mesma régua do corretor
		const [carteiras, processosAbertos] = await Promise.all([
			new DrizzleCarteiraDoCorretor().tamanhosPorCorretor([...ativosDo('CORRETOR'), ...ativosDo('GERENTE')]),
			new DrizzleProcessosDoCorrespondente().contarAbertosPorCorrespondente(ativosDo('CORRESPONDENTE')),
		])
		const temOQuePassar = (l: { id: string; papel: string }) =>
			((l.papel === 'CORRETOR' || l.papel === 'GERENTE' ? carteiras : processosAbertos).get(l.id) ?? 0) > 0

		const pessoas: EquipeLida['pessoas'] = [
			...linhas.map(l => {
				const sobrecarregado = l.ativo && l.papel === 'CORRESPONDENTE' && (l.carga ?? 0) > cargaMedia
				return {
					id: l.id,
					nome: l.nome,
					email: l.email,
					papel: l.papel,
					// a gerente só mostra carga quando carrega carteira: sem ela a coluna segue vazia
					carga: l.papel === 'GERENTE' && !temOQuePassar(l) ? null : (l.carga ?? null),
					ultimaAtividadeEm: data(l.ultima_atividade),
					whatsapp: l.whatsapp,
					situacao: (!l.ativo
						? 'DESATIVADO'
						: sobrecarregado
							? 'SOBRECARREGADO'
							: 'ATIVO') as EquipeLida['pessoas'][number]['situacao'],
					acoes: !l.ativo
						? (['REATIVAR'] as const)
						: (l.papel === 'CORRETOR' || l.papel === 'GERENTE' || l.papel === 'CORRESPONDENTE') &&
								temOQuePassar(l)
							? (['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'] as const)
							: (['PERMISSOES', 'DESATIVAR'] as const),
				}
			}),
			...convites.map(c => ({
				id: c.id,
				nome: c.nome,
				email: c.email,
				papel: c.papel,
				carga: null,
				ultimaAtividadeEm: null,
				// o convite de hoje não guarda o número: a pessoa o informa no aceite (task 92)
				whatsapp: null,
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
				TODOS: Number(n.TODOS ?? 0) + convitesPendentes,
				CORRETORES: Number(n.CORRETORES ?? 0),
				CORRESPONDENTES: Number(n.CORRESPONDENTES ?? 0),
				ADMINISTRADORES: Number(n.ADMINISTRADORES ?? 0),
				FINANCEIRO: Number(n.FINANCEIRO ?? 0),
				DESATIVADOS: Number(n.DESATIVADOS ?? 0),
			},
			pessoas,
		}
	}

	async visaoGeralDoCorretor(agora: Date, corretorId: string, dias?: number) {
		return doCorretor.visaoGeralDoCorretor(agora, corretorId, dias)
	}

	async leadsDoCorretor(
		agora: Date,
		corretorId: string,
		estado?: EstadoNaFilaDoCorretor,
		lista?: ListaDeLeadsDoCorretor,
	) {
		return doCorretor.leadsDoCorretor(agora, corretorId, estado, lista)
	}

	async carteiraDoCorretor(
		corretorId: string,
		aba?: AbaDaCarteiraDoCorretor,
		busca?: string,
		etapa?: EtapaDoCliente,
		pagina?: number,
	) {
		return doCorretor.carteiraDoCorretor(corretorId, aba, busca, etapa, pagina)
	}

	async interessesDoCorretor(corretorId: string, encerrados?: boolean, empreendimentoId?: string) {
		return doCorretor.interessesDoCorretor(corretorId, encerrados, empreendimentoId)
	}

	// As abas de leitura do cliente e da negociação moram em DrizzleLeiturasDasAbas.ts.
	interessesDoCliente(clienteId: string, corretorId?: string): Promise<InteresseDoClienteLido[] | null> {
		return dasAbas.interessesDoCliente(clienteId, corretorId)
	}

	visitas(recorte: RecorteDaAba, corretorId?: string): Promise<VisitaLida[] | null> {
		return dasAbas.visitas(recorte, corretorId)
	}

	historico(recorte: RecorteDaAba, corretorId?: string): Promise<HistoricoLido | null> {
		return dasAbas.historico(recorte, corretorId)
	}

	historicoDoProcesso(processoId: string, correspondenteId: string | null): Promise<HistoricoLido | null> {
		return dasAbas.historicoDoProcesso(processoId, correspondenteId)
	}

	async novaNegociacao(corretorId: string | undefined, clienteId: string, travaDoApp = false) {
		return doCorretor.novaNegociacao(corretorId, clienteId, travaDoApp)
	}

	/**
	 * B08. O detalhe da negociação é o mesmo da A06 — jornada, pedido pendente e unidade saem de
	 * uma consulta só, e duplicá-la aqui garantiria que as duas divergissem. O que o corretor vê
	 * a mais (o bloco do correspondente e a pendência com ele) vem do módulo dele.
	 */
	async negociacaoDoCorretor(corretorId: string, id: string) {
		if (!(await doCorretor.negociacaoEhDele(corretorId, id))) return null
		const lida = await this.negociacaoCompleta(id)
		if (!lida) return null
		return {
			...lida,
			contagem: await dasAbas.contagemDaNegociacao(id),
			acoes: doCorretor.acoesDoCorretor(
				lida.etapa,
				lida.financiamento?.etapa ?? null,
				lida.financiamento?.assinatura ?? null,
			),
			desistenciaAvisada: await doCorretor.desistenciaAvisada(id, corretorId),
		}
	}

	filaDoFinanceiro(etapa?: EtapaFinanceiro): Promise<FilaDoFinanceiroLida> {
		return doFinanceiro.filaDoFinanceiro(etapa)
	}

	simulacaoDoCorretor(id: string, corretorId?: string) {
		return doCorretor.simulacaoDoCorretor(id, corretorId)
	}

	async trilha(filtro: FiltroDaTrilha): Promise<TrilhaLida> {
		const periodo = sql`e.em >= ${filtro.de} and e.em < ${filtro.ate}`
		const texto = filtro.busca?.trim() ?? ''
		// o CPF só entra quando o texto é de CPF: os dígitos de "T2 · 704" achavam o CPF com 2704
		const digitos = /^[\d.\-\s]+$/.test(texto) ? texto.replace(/\D/g, '') : ''
		/**
		 * Cliente pelo nome ou pelos dígitos do CPF; unidade pelo "empreendimento · bloco · número",
		 * no evento da própria unidade ou da negociação dela.
		 */
		const busca = texto
			? sql`and (
				exists (
					select 1 from cliente bc where bc.id = e.cliente_id and (
						bc.nome ilike ${doCorretor.trecho(texto)}
						${digitos.length >= 3 ? sql`or bc.cpf like ${doCorretor.trecho(digitos)}` : sql``}
					)
				)
				or exists (
					select 1 from unidade bu join empreendimento be on be.id = bu.empreendimento_id
					where (be.nome || ' · ' || bu.bloco || ' · ' || bu.numero) ilike ${doCorretor.trecho(texto)}
						and (
							(e.entidade = 'unidade' and bu.id = e.entidade_id)
							or (e.entidade = 'negociacao' and bu.id = (select bn.unidade_id from negociacao bn where bn.id = e.entidade_id))
						)
				)
				-- a negociação sem unidade (task 93) se acha pelo empreendimento
				or exists (
					select 1 from negociacao bn join empreendimento be on be.id = bn.empreendimento_id
					where e.entidade = 'negociacao' and bn.id = e.entidade_id and bn.unidade_id is null
						and be.nome ilike ${doCorretor.trecho(texto)}
				)
			)`
			: sql``
		const onde = sql`
			${periodo}
			${filtro.autorId ? sql`and e.autor_id = ${filtro.autorId}` : sql``}
			${filtro.papeis?.length ? sql`and e.autor_papel in (${lista(filtro.papeis)})` : sql``}
			${filtro.categoria ? sql`and e.entidade in (${lista(CATEGORIAS_DA_TRILHA[filtro.categoria])})` : sql``}
			${busca}
		`
		// task 42: a página, com o total do recorte e o desempate por id
		const lida = await lerPagina<{
			id: string
			em: string | Date
			acao: string
			entidade: string
			entidade_id: string
			autor: string | null
			papel: string | null
			cliente: string | null
			dados: Record<string, unknown>
		}>(
			sql`
				select e.id, e.em, e.acao, e.entidade, e.entidade_id, e.autor_nome as autor, e.autor_papel as papel,
					c.nome as cliente, e.dados
				from evento_auditoria e
				left join cliente c on c.id = e.cliente_id
				where ${onde}`,
			sql`order by e.em desc, e.id desc`,
			filtro.pagina ?? 1,
		)
		const eventos = lida.linhas
		// O nome mais recente de cada pessoa: o evento guarda o nome da época.
		const autores = (
			await db.execute<{ id: string; nome: string }>(sql`
				select id, nome from (
					select distinct on (e.autor_id) e.autor_id as id, coalesce(e.autor_nome, 'Sem nome') as nome
					from evento_auditoria e
					where ${periodo} and e.autor_tipo = 'USUARIO' and e.autor_id is not null
					order by e.autor_id, e.em desc
				) pessoas
				order by nome, id
			`)
		).rows
		return {
			total: lida.pagina.total,
			pagina: lida.pagina,
			autores,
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
	visaoGeralDoCorrespondente(
		agora: Date,
		correspondenteId: string,
		empreendimentoId?: string,
	): Promise<VisaoGeralDoCorrespondenteLida> {
		return doCorrespondente.visaoGeralDoCorrespondente(agora, correspondenteId, empreendimentoId)
	}

	processoDoCorrespondente(
		id: string,
		correspondenteId: string | null,
		leitorId?: string,
	): Promise<ProcessoDoCorrespondenteLido | null> {
		return doCorrespondente.processoDoCorrespondente(id, correspondenteId, leitorId)
	}

	avisadosPelaGerente(
		onde: { entidade: string; entidadeId: string; clienteId: string | null },
		leitorId: string,
	): Promise<DestinosDoForcarLidos['avisados']> {
		// fora de transação: a mesma conta da derivação, lida pela conexão comum (a consulta é a mesma)
		return avisadosPelaGerente(onde, leitorId, db as unknown as Transaction)
	}

	documentoEmRevisao(id: string, correspondenteId: string | null): Promise<DocumentoEmRevisaoLido | null> {
		return doCorrespondente.documentoEmRevisao(id, correspondenteId)
	}

	disponibilidade(agora: Date, correspondenteId: string): Promise<DisponibilidadeLida> {
		return doCorrespondente.disponibilidade(agora, correspondenteId)
	}

	filaDePedidosDoTitular(agora: Date, filtro: FiltroDePedidos): Promise<FilaDePedidosLida> {
		return doTitular.filaDePedidosDoTitular(agora, filtro)
	}

	titularesParaPedido(busca: string, comLeads = false): Promise<TitularLido[]> {
		return doTitular.titularesParaPedido(busca, comLeads)
	}

	detalheDoPedidoDoTitular(agora: Date, id: string): Promise<DetalheDoPedidoLido | null> {
		return doTitular.detalheDoPedidoDoTitular(agora, id)
	}

	buscaGlobal(termo: string, recorte: RecorteDaBusca, limite: number): Promise<BuscaGlobalLida> {
		return daBusca.buscaGlobal(termo, recorte, limite)
	}
}
