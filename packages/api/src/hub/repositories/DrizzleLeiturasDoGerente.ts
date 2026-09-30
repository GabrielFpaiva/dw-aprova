import { mascararCpf, mesCivil } from '@hub/objects'
import { prazosVigentes } from '@regra/repositories'
import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
import { type SQL, sql } from 'drizzle-orm'
import {
	ESTADOS_DA_FILA,
	type EstadoNaFila,
	type FilaDePedidosLida,
	type FiltroDosLeadsDoGerente,
	type LeadsDoGerenteLidos,
	type VisaoGeralDoGerenteLida,
} from './LeiturasDoHub'

/** Onde a A15 conta "vence em até 3 dias": a visão geral mostra os mesmos pedidos. */
const URGENTE_EM_DIAS = 3

const DIA_MS = 24 * 60 * 60 * 1000
const SEMANA_MS = 7 * DIA_MS
/** O corte das listas do Hub; a paginação é a task 42. A prioridade vem antes, e cabe sempre. */
const LINHAS_DA_FILA = 50

/** `('A', 'B')` com os valores como parâmetros. */
const umaLista = (valores: readonly string[]) =>
	sql`(${sql.join(
		valores.map(v => sql`${v}`),
		sql`, `,
	)})`

/**
 * A busca da fila: trecho do nome, sem diferença de maiúsculas, ou dígitos do CPF (três ou mais) —
 * a mesma régua da busca da B04 (`DrizzleLeiturasDoCorretor.filtroDaBusca`). `%` e `_` são letras.
 */
function filtroDaBusca(busca: string | undefined): SQL {
	const texto = busca?.trim() ?? ''
	if (!texto) return sql``
	const literal = (valor: string) => `%${valor.replace(/[\\%_]/g, c => `\\${c}`)}%`
	const digitos = texto.replace(/\D/g, '')
	// o lead da captura (task 60) não tem cliente: o nome é o que a pessoa deixou
	return sql`and (
		coalesce(c.nome, l.nome) ilike ${literal(texto)}
		${digitos.length >= 3 ? sql`or c.cpf like ${literal(digitos)}` : sql``}
	)`
}

/**
 * A02 · Leads para recuperar, do Gerente (task 53). A régua da fila é a da B02 — quem já tem negociação
 * viva não está mais "para recuperar" — sem o recorte da carteira: o Gerente vê todos os corretores.
 *
 * Desde a task 60 a fila tem também o lead da captura, sem cliente: vem com o nome que a pessoa deixou,
 * sem CPF e sem corretor. O cliente sem corretor (o do app sem link, o que o Gerente cadastrou) também
 * vem sem corretor: é o que espera a atribuição (task 63).
 *
 * O corretor escolhido recorta tudo (lista, contagem, indicadores); a aba e a busca, só a lista, para as
 * abas continuarem dizendo quanto há em cada estado. "Vencendo o prazo" é o `CONTATO_PENDENTE` parado
 * há mais que o prazo da G05, lido agora: a mudança do Gerente na regra vale na próxima leitura.
 */
export async function leadsDoGerente(
	agora: Date,
	filtro: FiltroDosLeadsDoGerente,
): Promise<LeadsDoGerenteLidos> {
	const { leadSemContatoDias } = await prazosVigentes()
	const vencido = new Date(agora.getTime() - leadSemContatoDias * DIA_MS).toISOString()
	const semana = new Date(agora.getTime() - SEMANA_MS).toISOString()
	const mes = mesCivil(agora)

	const doCorretor = filtro.corretorId ? sql`and c.corretor_id = ${filtro.corretorId}` : sql``
	const semNegociacaoViva = sql`not exists (
		select 1 from negociacao n
		where n.cliente_id = l.cliente_id and n.etapa not in ${umaLista(ETAPAS_ENCERRADAS)}
	)`
	const naFila = sql`l.estado in ${umaLista(ESTADOS_DA_FILA)} and ${semNegociacaoViva} ${doCorretor}`
	const vencendo = sql`(l.estado = 'CONTATO_PENDENTE' and l.updated_at < ${vencido}::timestamptz)`

	const { rows } = await db.execute<{
		id: string
		cliente_id: string | null
		cliente: string | null
		cpf: string | null
		corretor: string | null
		esperando_desde_em: string
		estado: EstadoNaFila
		vencendo: boolean
		origem: string | null
	}>(sql`
		select l.id, l.cliente_id, coalesce(c.nome, l.nome) as cliente, c.cpf, u.nome as corretor, l.origem,
			l.updated_at as esperando_desde_em, l.estado, ${vencendo} as vencendo
		from lead l
			-- left: o lead da captura (task 60) chega antes do CPF, sem cliente
			left join cliente c on c.id = l.cliente_id
			left join usuario u on u.id = c.corretor_id
		where ${naFila}
			${filtro.estado ? sql`and l.estado = ${filtro.estado}` : sql``}
			${filtroDaBusca(filtro.busca)}
		order by ${vencendo} desc, l.updated_at asc, l.id asc
		limit ${LINHAS_DA_FILA}
	`)

	/** A contagem e os indicadores numa passada: o `filter` de cada número sobre o recorte do corretor. */
	const [n] = (
		await db.execute<Record<string, number>>(sql`
			select
				count(*) filter (where ${naFila})::int as "naFila",
				count(*) filter (where ${naFila} and l.created_at >= ${semana}::timestamptz)::int as "novosNaSemana",
				count(*) filter (where ${naFila} and l.estado = 'CONTATO_PENDENTE')::int as "contatoPendente",
				count(*) filter (where ${naFila} and ${vencendo})::int as "vencendoOPrazo",
				${sql.join(
					ESTADOS_DA_FILA.map(
						e => sql`count(*) filter (where ${naFila} and l.estado = ${e})::int as ${sql.identifier(e)}`,
					),
					sql`, `,
				)},
				-- Os de recuperação medem trabalho feito, e não saem quando o recuperado vira negociação.
				count(*) filter (where l.estado = 'RECUPERADO' and l.liberado_em >= ${mes.inicio.toISOString()}::timestamptz
					and l.liberado_em < ${mes.fim.toISOString()}::timestamptz ${doCorretor})::int as "recuperadosNoMes",
				count(*) filter (where l.estado = 'RECUPERADO' ${doCorretor})::int as "recuperados",
				count(*) filter (where l.estado in ('CONTATO_REALIZADO', 'EM_AVALIACAO', 'RECUPERADO', 'SEM_POSSIBILIDADE')
					${doCorretor})::int as "contatados"
			from lead l left join cliente c on c.id = l.cliente_id
		`)
	).rows
	const numero = (chave: string) => Number(n?.[chave] ?? 0)

	const { rows: corretores } = await db.execute<{ id: string; nome: string }>(sql`
		select u.id, u.nome
		from usuario u
		where u.papel = 'CORRETOR'
			and (u.ativo or exists (
				select 1 from lead l join cliente c on c.id = l.cliente_id
				where c.corretor_id = u.id and l.estado in ${umaLista(ESTADOS_DA_FILA)} and ${semNegociacaoViva}
			))
		order by u.nome, u.id
	`)

	return {
		indicadores: {
			naFila: numero('naFila'),
			novosNaSemana: numero('novosNaSemana'),
			contatoPendente: numero('contatoPendente'),
			vencendoOPrazo: numero('vencendoOPrazo'),
			recuperadosNoMes: numero('recuperadosNoMes'),
			recuperadosSobreContatados: numero('contatados')
				? Math.round((100 * numero('recuperados')) / numero('contatados'))
				: 0,
		},
		prazoDeContatoDias: leadSemContatoDias,
		contagem: {
			TODOS: numero('naFila'),
			...(Object.fromEntries(ESTADOS_DA_FILA.map(e => [e, numero(e)])) as Record<EstadoNaFila, number>),
		},
		corretores: corretores.map(c => ({ id: c.id, nome: c.nome })),
		leads: rows.map(l => ({
			id: l.id,
			clienteId: l.cliente_id,
			cliente: l.cliente ?? 'Cliente sem nome',
			cpf: l.cpf ? mascararCpf(l.cpf) : null,
			corretor: l.corretor,
			motivoDoBloqueio: null,
			esperandoDesdeEm: new Date(l.esperando_desde_em),
			estado: l.estado,
			vencendoOPrazo: Boolean(l.vencendo),
			origem: l.origem,
		})),
	}
}

/**
 * As consultas da visão geral do Gerente (fase 2D), fora de `DrizzleLeiturasDoHub` como as do corretor,
 * do correspondente e do titular. Os pedidos do titular vêm da mesma fila da A15, recortada aqui,
 * para os dois lugares nunca discordarem sobre o que está vencendo.
 */
export async function visaoGeralDoGerente(
	filaDePedidos: () => Promise<FilaDePedidosLida>,
): Promise<VisaoGeralDoGerenteLida> {
	const [equipe] = (
		await db.execute<VisaoGeralDoGerenteLida['equipe']>(sql`
			select
				(select count(*) from usuario where ativo and papel = 'CORRETOR')::int as "corretoresAtivos",
				(select count(*) from usuario where ativo and papel = 'CORRESPONDENTE')::int as "correspondentesAtivos",
				-- A mesma régua da Equipe (A11), que mostra o convite vencido para o Gerente reenviar (review da #83).
				(select count(*) from convite where aceito_em is null)::int as "convitesPendentes"
		`)
	).rows

	const liberacoes = (
		await db.execute<VisaoGeralDoGerenteLida['liberacoes'][number]>(sql`
			select s.id, s.negociacao_id as "negociacaoId", coalesce(c.nome, 'Cliente sem nome') as cliente,
				u.nome as solicitante, s.motivo, s.created_at as "criadaEm"
			from solicitacao s
			join negociacao n on n.id = s.negociacao_id
			join cliente c on c.id = n.cliente_id
			join usuario u on u.id = s.solicitante_id
			where s.tipo = 'LIBERACAO_DE_ACESSO' and s.estado = 'PENDENTE'
			order by s.created_at
		`)
	).rows

	/** O aviso mais recente de cada negociação que ainda está em contrato assinado. */
	const desistencias = (
		await db.execute<VisaoGeralDoGerenteLida['desistencias'][number]>(sql`
			select distinct on (n.id) n.id as "negociacaoId", coalesce(c.nome, 'Cliente sem nome') as cliente,
				u.nome as corretor, e.dados ->> 'motivo' as motivo, e.em as "avisadaEm"
			from evento_auditoria e
			join negociacao n on n.id = e.entidade_id
			join cliente c on c.id = n.cliente_id
			join usuario u on u.id = n.corretor_id
			where e.acao = 'avisar_desistencia' and n.etapa = 'CONTRATO_ASSINADO'
			order by n.id, e.em desc
		`)
	).rows.sort((a, b) => new Date(a.avisadaEm).getTime() - new Date(b.avisadaEm).getTime())

	const { pedidos } = await filaDePedidos()
	return {
		equipe: equipe ?? { corretoresAtivos: 0, correspondentesAtivos: 0, convitesPendentes: 0 },
		liberacoes: liberacoes.map(l => ({ ...l, criadaEm: new Date(l.criadaEm) })),
		desistencias: desistencias.map(d => ({ ...d, avisadaEm: new Date(d.avisadaEm) })),
		pedidosDoTitular: pedidos.filter(p => p.diasRestantes !== null && p.diasRestantes <= URGENTE_EM_DIAS),
	}
}
