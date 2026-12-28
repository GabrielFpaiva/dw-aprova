import type { EstadoCivil, TipoRenda } from '@cliente/enums'
import { tiposQueFaltam } from '@documento/objects'
import { RETOMADO } from '@followup/repositories'
import {
	DIA_MS,
	type FatosDaPessoa,
	type FiltroDaEsteira,
	type OrigemDoCartao,
	type PessoaLida,
} from '@hub/objects'
import { Mes } from '@meta/objects'
import { prazosVigentes } from '@regra/repositories'
import { db } from '@shared/db/drizzle'
import { type SQL, sql } from 'drizzle-orm'
import { conversasDaDuda } from './DrizzleLeituraDaDuda'
import { desempenhoDosCorretores, filtroDaOrigem } from './DrizzleLeiturasDoGerente'
import {
	DISTRIBUICAO_DO_ENVIO,
	distribuicaoDoEnvio,
	type LinhaDaDistribuicao,
	quemRecebeOLead,
	ULTIMO_ENVIO_DO_LEAD,
	umaLista,
} from './envioDoLead'
import type { EsteiraLida, FiltroDeOrigem } from './LeiturasDoHub'

/** Olhar não é registro: sem esta lista, a gerente apagaria o vermelho só de investigar. */
const ACOES_DE_LEITURA = [
	'ler_lead_aberto',
	'obter_documento',
	'abrir_arquivo_do_documento',
	'baixar_documento',
	'baixar_print_da_analise',
	'baixar_pdf_da_simulacao',
	'baixar_formulario',
	'baixar_assinado',
] as const

/** A visita realizada ainda traz o cliente sem lead por este tempo. */
const VISITA_RECENTE_DIAS = 30

/** O último evento de `quais`, sem as leituras. */
const ultimoEvento = (quais: SQL): SQL => sql`(
	select max(e.em) from evento_auditoria e where ${quais} and e.acao not in ${umaLista(ACOES_DE_LEITURA)}
)`

/** A negociação de alias `n` está viva e antes do contrato. Pela etapa: o contrato de antes da 0057 não tem data. */
const VIVA = sql`n.etapa in ('INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO')`

type Data = string | Date
const data = (valor: Data | null): Date | null => (valor === null ? null : new Date(valor))

type LinhaDaOrigem = {
	canal: string | null
	campanha: string | null
	anuncio: string | null
	link: string | null
}
const ORIGEM = sql`l.origem as canal, l.campanha, l.anuncio, l.link`
const origemDe = ({ canal, campanha, anuncio, link }: LinhaDaOrigem): OrigemDoCartao => ({
	canal,
	campanha,
	anuncio,
	link,
})

type Linha = LinhaDaOrigem & {
	lead_id: string | null
	cliente_id: string | null
	nome: string | null
	renda: TipoRenda | null
	estado_civil: EstadoCivil | null
	lead_estado: NonNullable<FatosDaPessoa['lead']>['estado']
	lead_criado_em: Data
	lead_atualizado_em: Data
	voltou_em: Data | null
	vinculado_em: Data | null
	registro_em: Data
	responsavel_id: string | null
	responsavel: string
	envio_situacao: NonNullable<FatosDaPessoa['envio']>['situacao'] | null
	envio_corretor_id: string
	envio_corretor: string
	envio_enviado_em: Data
	envio_expira_em: Data
	envio_fim: Data
	visita_estado: NonNullable<FatosDaPessoa['visita']>['estado'] | null
	visita_criada_em: Data
	visita_inicio_em: Data
	visita_fim_em: Data
	negociacao_id: string | null
	negociacao_viva: boolean
	negociacao_criada_em: Data
	negociacao_encerrada_em: Data
	processo_etapa: NonNullable<FatosDaPessoa['processo']>['etapa'] | null
	processo_movimento_em: Data
	processo_encerrado_em: Data | null
	follow_up_estado: 'ATIVO' | 'ENCERRADO' | null
	follow_up_encerramento: NonNullable<FatosDaPessoa['followUp']>['encerramento']
	follow_up_criado_em: Data
	follow_up_encerrado_em: Data | null
	follow_up_retomado: boolean
	contrato_em: Data | null
}

/**
 * Uma linha por pessoa: todo lead, e o cliente sem lead que ainda tem o que acompanhar. `lead.cliente_id` é único e
 * cada fato vem de um lateral de uma linha, então nada se repete.
 *
 * shortcut: carrega todas as pessoas ativas, rever com alguns milhares. Os laterais da negociação leem a tabela uma
 * vez por pessoa, numa tela que relê a cada 30 s (5 s com o diálogo do envio aberto): quando pesar, agregar
 * `negociacao` uma vez só.
 */
async function lerPessoas(agora: Date): Promise<PessoaLida[]> {
	const visitaRecente = new Date(agora.getTime() - VISITA_RECENTE_DIAS * DIA_MS).toISOString()
	const [{ rows }, { rows: documentos }] = await Promise.all([
		db.execute<Linha & LinhaDaDistribuicao>(sql`
			select l.id as lead_id, c.id as cliente_id, coalesce(c.nome, l.nome) as nome, ${ORIGEM},
				c.renda_tipo::text as renda, c.estado_civil::text as estado_civil,
				l.estado as lead_estado, l.created_at as lead_criado_em, l.updated_at as lead_atualizado_em,
				(
					select max(e.em) from conversa k
						join evento_auditoria e on e.entidade = 'conversa' and e.entidade_id = k.id
					where k.lead_id = l.id and e.acao = 'entregar_lead' and e.dados ->> 'voltouAFila' = 'true'
				) as voltou_em,
				(
					select max(e.em) from evento_auditoria e
					where e.entidade = 'lead' and e.entidade_id = l.id and e.acao = 'vincular_lead'
				) as vinculado_em,
				greatest(
					l.created_at, c.created_at,
					${ultimoEvento(sql`e.cliente_id = c.id and e.autor_tipo = 'USUARIO' and e.entidade <> 'pedido_titular'`)},
					-- o evento da captura, antes do vínculo, não tem cliente
					${ultimoEvento(sql`e.entidade = 'lead' and e.entidade_id = l.id and e.autor_tipo = 'USUARIO'`)}
				) as registro_em,
				r.id as responsavel_id, r.nome as responsavel,
				envio.situacao as envio_situacao, envio.corretor_id as envio_corretor_id, envio.corretor as envio_corretor,
				envio.enviada_em as envio_enviado_em, envio.expira_em as envio_expira_em,
				coalesce(envio.aceita_em, envio.fim) as envio_fim, ${DISTRIBUICAO_DO_ENVIO},
				vis.estado as visita_estado, vis.created_at as visita_criada_em, vis.inicio_em as visita_inicio_em,
				vis.fim_em as visita_fim_em,
				neg.id as negociacao_id, neg.viva as negociacao_viva, neg.created_at as negociacao_criada_em,
				neg.encerrada_em as negociacao_encerrada_em,
				proc.etapa as processo_etapa, proc.movimento_em as processo_movimento_em,
				proc.encerrado_em as processo_encerrado_em,
				fu.estado as follow_up_estado, fu.encerramento as follow_up_encerramento,
				fu.criado_em as follow_up_criado_em, fu.encerrado_em as follow_up_encerrado_em,
				fu.retomado as follow_up_retomado,
				con.em as contrato_em
			from lead l
				full join cliente c on c.id = l.cliente_id
				left join usuario r on r.id = coalesce(c.corretor_id, l.responsavel_id)
				${ULTIMO_ENVIO_DO_LEAD(agora)}
				-- a viva (o banco só deixa uma por cliente) ou, sem ela, a última cancelada, assinada ou não
				left join lateral (
					select n.id, n.created_at, n.encerrada_em, ${VIVA} as viva
					from negociacao n
					where n.cliente_id = c.id and (${VIVA} or n.etapa = 'CANCELADA')
					order by viva desc, n.encerrada_em desc, n.id
					limit 1
				) neg on true
				-- a régua de Candidatos.processosParados, sem as leituras
				left join lateral (
					select p.etapa, p.encerrado_em, greatest(
						p.criado_em, p.atualizado_em,
						${ultimoEvento(sql`e.entidade = 'processo_caixa' and e.entidade_id = p.id and e.autor_tipo <> 'SISTEMA'`)}
					) as movimento_em
					from processo_caixa p
					where p.negociacao_id = neg.id
					order by p.criado_em desc, p.id
					limit 1
				) proc on true
				left join lateral (
					-- sem a data (contrato de antes da 0057), o mais perto dela
					select max(coalesce(n.contrato_assinado_em, n.encerrada_em, n.updated_at)) as em from negociacao n
					where n.cliente_id = c.id and n.etapa in ('CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE')
				) con on true
				left join lateral (
					select f.estado, f.encerramento, f.criado_em, f.encerrado_em, ${RETOMADO} as retomado
					from follow_up f
					where f.cliente_id = c.id
					order by f.criado_em desc, f.id
					limit 1
				) fu on true
				-- primeiro a marcada depois do contrato, do follow-up (menos o RETOMOU) ou da recusa: a esquecida de antes
				-- deles não conta na regra. Entre as agendadas, a de início mais antigo: a que passou sem resultado, depois a
				-- mais próxima
				left join lateral (
					select v.estado, v.created_at, v.inicio_em, v.fim_em from visita v
					where v.cliente_id = c.id
					order by v.created_at > greatest(
							con.em,
							case when fu.encerramento is distinct from 'RETOMOU' then greatest(fu.criado_em, fu.encerrado_em) end,
							case when proc.etapa = 'CREDITO_NAO_APROVADO' then proc.encerrado_em end
						) desc,
						v.estado = 'AGENDADA' desc,
						case when v.estado = 'AGENDADA' then v.inicio_em end,
						v.created_at desc, v.id
					limit 1
				) vis on true
			where l.id is not null
				or neg.viva
				or exists (
					select 1 from visita v
					where v.cliente_id = c.id
						and (v.estado = 'AGENDADA'
							or (v.estado = 'REALIZADA' and v.inicio_em >= ${visitaRecente}::timestamptz))
				)
		`),
		// a contagem de `documentacaoQueFalta`, para todas as negociações vivas de uma vez
		db.execute<{ negociacao_id: string; tipo: string; chegados: number }>(sql`
			select n.id as negociacao_id, d.tipo::text as tipo, count(*)::int as chegados
			from negociacao n join documento d on d.cliente_id = n.cliente_id
			where ${VIVA}
				and d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO')
				and (d.negociacao_id is null or d.negociacao_id = n.id)
			group by n.id, d.tipo
		`),
	])

	const chegadosPorNegociacao = new Map<string, Map<string, number>>()
	for (const { negociacao_id, tipo, chegados } of documentos) {
		const daNegociacao = chegadosPorNegociacao.get(negociacao_id) ?? new Map<string, number>()
		chegadosPorNegociacao.set(negociacao_id, daNegociacao.set(tipo, chegados))
	}

	return rows.map(l => ({
		id: (l.lead_id ?? l.cliente_id) as string,
		nome: l.nome,
		origem: origemDe(l),
		fatos: {
			lead: l.lead_id
				? {
						estado: l.lead_estado,
						criadoEm: new Date(l.lead_criado_em),
						atualizadoEm: new Date(l.lead_atualizado_em),
						voltouEm: data(l.voltou_em),
					}
				: null,
			responsavel: l.responsavel_id ? { id: l.responsavel_id, nome: l.responsavel } : null,
			envio: l.envio_situacao
				? {
						situacao: l.envio_situacao,
						corretor: { id: l.envio_corretor_id, nome: l.envio_corretor },
						enviadoEm: new Date(l.envio_enviado_em),
						expiraEm: new Date(l.envio_expira_em),
						fim: new Date(l.envio_fim),
						distribuicao: distribuicaoDoEnvio(l),
					}
				: null,
			visita: l.visita_estado
				? {
						estado: l.visita_estado,
						criadaEm: new Date(l.visita_criada_em),
						inicioEm: new Date(l.visita_inicio_em),
						fimEm: new Date(l.visita_fim_em),
					}
				: null,
			negociacao: l.negociacao_id
				? {
						viva: l.negociacao_viva,
						criadaEm: new Date(l.negociacao_criada_em),
						// sem o `updated_at`, que a transferência de carteira muda
						movimentoEm: l.negociacao_viva
							? new Date(Math.max(+new Date(l.negociacao_criada_em), +new Date(l.registro_em)))
							: new Date(l.negociacao_encerrada_em),
					}
				: null,
			processo: l.processo_etapa
				? {
						etapa: l.processo_etapa,
						movimentoEm: new Date(l.processo_movimento_em),
						encerradoEm: data(l.processo_encerrado_em),
					}
				: null,
			documentosFaltando:
				l.negociacao_id && l.negociacao_viva
					? tiposQueFaltam(
							{ renda: l.renda, estadoCivil: l.estado_civil },
							chegadosPorNegociacao.get(l.negociacao_id) ?? new Map(),
							l.processo_etapa === 'AGUARDANDO_ASSINATURA',
						).length
					: 0,
			followUp: l.follow_up_estado
				? {
						ativo: l.follow_up_estado === 'ATIVO',
						encerramento: l.follow_up_encerramento,
						criadoEm: new Date(l.follow_up_criado_em),
						encerradoEm: data(l.follow_up_encerrado_em),
						retomado: l.follow_up_retomado,
					}
				: null,
			contratoEm: data(l.contrato_em),
			vinculadoEm: data(l.vinculado_em),
			registroEm: new Date(l.registro_em),
		},
	}))
}

/**
 * Os fatos da esteira (task 130.1). Pessoas e contratos vêm inteiros: quem filtra, conta e corta é `montarEsteira`. O
 * mês e o filtro mudam só `noMes`, `meta` e os contratos (o mês).
 */
export async function esteira(
	agora: Date,
	mesLido: string,
	filtro: FiltroDaEsteira,
	gerenteId: string,
): Promise<EsteiraLida> {
	const { inicio, fim } = Mes.de(mesLido).intervalo()
	const noMes = (coluna: SQL) =>
		sql`${coluna} >= ${inicio.toISOString()}::timestamptz and ${coluna} < ${fim.toISOString()}::timestamptz`
	const doFiltro = (corretor: SQL) => sql`
		${filtro.corretor ? sql`and ${corretor} = ${filtro.corretor}` : sql``}
		${filtroDaOrigem(filtro.canal as FiltroDeOrigem | undefined)}`
	/** A régua de `desempenhoDosCorretores`. */
	const VENDA_DO_MES = sql`${noMes(sql`n.contrato_assinado_em`)} and n.etapa <> 'CANCELADA' and n.vendedor_id is not null`

	const [pessoas, { rows: contratos }, { rows: totais }, desempenho, prazos, destinos, duda] =
		await Promise.all([
			lerPessoas(agora),
			db.execute<
				LinhaDaOrigem & {
					id: string
					nome: string | null
					vendedor_id: string
					vendedor: string
					assinado_em: Data
				}
			>(sql`
			select n.id, coalesce(c.nome, l.nome) as nome, ${ORIGEM}, u.id as vendedor_id, u.nome as vendedor,
				n.contrato_assinado_em as assinado_em
			from negociacao n
				join cliente c on c.id = n.cliente_id
				join usuario u on u.id = n.vendedor_id
				left join lead l on l.cliente_id = n.cliente_id
			where ${VENDA_DO_MES}
		`),
			db.execute<EsteiraLida['noMes']>(sql`
			select
				(
					select count(*) from lead l left join cliente c on c.id = l.cliente_id
					where ${noMes(sql`l.created_at`)} ${doFiltro(sql`coalesce(c.corretor_id, l.responsavel_id)`)}
				)::int as "TRIAGEM",
				(
					select count(distinct e.lead_id) from envio_de_lead e join lead l on l.id = e.lead_id
					where ${noMes(sql`e.aceita_em`)} ${doFiltro(sql`e.corretor_id`)}
				)::int as "CORRETOR",
				(
					select count(*) from visita v left join lead l on l.cliente_id = v.cliente_id
					where ${noMes(sql`v.inicio_em`)} and v.estado <> 'CANCELADA' ${doFiltro(sql`v.corretor_id`)}
				)::int as "VISITA",
				(
					select count(*) from processo_caixa p
						join negociacao n on n.id = p.negociacao_id
						left join lead l on l.cliente_id = n.cliente_id
					where ${noMes(sql`p.criado_em`)} ${doFiltro(sql`n.corretor_id`)}
				)::int as "CREDITO",
				(
					select count(*) from negociacao n left join lead l on l.cliente_id = n.cliente_id
					where ${VENDA_DO_MES} ${doFiltro(sql`n.vendedor_id`)}
				)::int as "CONTRATO"
		`),
			desempenhoDosCorretores(mesLido),
			prazosVigentes(),
			quemRecebeOLead(gerenteId),
			conversasDaDuda(),
		])

	const meta = filtro.corretor
		? desempenho.corretores.find(c => c.id === filtro.corretor)?.meta
		: desempenho.totais.meta

	// Desempenho traz também o desativado que só tem meta: esse não entra no filtro.
	const corretores = new Map(
		desempenho.corretores
			.filter(c => (c.ativo && c.recebeMeta) || c.vendas > 0)
			.map(({ id, nome }) => [id, { id, nome }]),
	)
	for (const { fatos } of pessoas) {
		const { responsavel, envio } = fatos
		if (responsavel) corretores.set(responsavel.id, responsavel)
		// na espera do aceite, o filtro é por quem recebeu
		if (envio?.situacao === 'AGUARDANDO') corretores.set(envio.corretor.id, envio.corretor)
	}

	return {
		pessoas,
		duda,
		contratos: contratos.map(k => ({
			id: k.id,
			nome: k.nome,
			origem: origemDe(k),
			vendedor: { id: k.vendedor_id, nome: k.vendedor },
			assinadoEm: new Date(k.assinado_em),
		})),
		noMes: totais[0] as EsteiraLida['noMes'],
		// a soma de quem não tem meta é zero, e zero não é meta
		meta: filtro.canal ? null : meta || null,
		corretores: [...corretores.values()].sort(
			(a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.id.localeCompare(b.id),
		),
		prazos,
		...destinos,
	}
}
