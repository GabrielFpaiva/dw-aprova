import { mascararCpf, mesCivil } from '@hub/objects'
import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'
import {
	ESTADOS_DA_FILA_DO_CORRETOR,
	type EstadoNaFilaDoCorretor,
	type ItemDaFilaDoCorretor,
	type LeadsDoCorretorLidos,
	type VisaoGeralDoCorretorLida,
} from './LeiturasDoHub'

/**
 * As consultas das telas do corretor (B01–B10), fora de `DrizzleLeiturasDoHub` pela mesma razão
 * das do correspondente: o arquivo cabe na cabeça. O token continua um só, e a classe delega.
 *
 * Todo recorte é a carteira dele — `cliente.corretor_id` para cliente e lead, e o `corretor_id`
 * da própria linha para interesse, visita e negociação. O que não é dele volta vazio ou null.
 */

const DIA_MS = 24 * 60 * 60 * 1000
/** O prazo de contato da `G05` enquanto ela não é editável — o mesmo que a A02 já assume. */
const PRAZO_DE_CONTATO_MS = 2 * DIA_MS
/** A B01 mostra seis itens; o resto fica atrás do "Ver tudo". */
const LINHAS_DA_FILA = 6
/** A visita entra na fila do dia quando começa nas próximas 36 h ("amanhã às 15 h", no pen). */
const JANELA_DA_VISITA_MS = 36 * 60 * 60 * 1000

const data = (valor: Date | string | null | undefined): Date | null => (valor ? new Date(valor) : null)

/**
 * A fila do dia: tudo que espera uma ação do corretor, numa lista só.
 *
 * Cada pedaço traz o mesmo formato — tipo, cliente, detalhe, desde quando e para onde o clique
 * leva. A ordem é do mais antigo para o mais novo, que é o que põe o atrasado em cima.
 */
async function filaDoDia(corretorId: string, agora: Date): Promise<ItemDaFilaDoCorretor[]> {
	const limiteDaVisita = new Date(agora.getTime() + JANELA_DA_VISITA_MS)
	const { rows } = await db.execute<{
		tipo: ItemDaFilaDoCorretor['tipo']
		cliente_id: string
		cliente: string | null
		detalhe: string
		desde_em: string
		href: string
	}>(sql`
		with unidade_texto as (
			select u.id, e.nome || ' · ' || u.bloco || ' · ' || u.numero as texto
			from unidade u join empreendimento e on e.id = u.empreendimento_id
		)
		select 'LEAD_SEM_CONTATO' as tipo, c.id as cliente_id, c.nome as cliente,
			'Lead sem contato desde a captura' as detalhe, l.created_at as desde_em,
			'/dwhub/leads' as href
		from lead l join cliente c on c.id = l.cliente_id
		where c.corretor_id = ${corretorId} and l.estado in ('NOVO', 'CONTATO_PENDENTE')

		union all
		select 'INTERESSE_NOVO', c.id, c.nome,
			'Interesse em ' || ut.texto || ' · aguardando seu retorno', i.created_at,
			'/dwhub/interesses'
		from interesse i
			join cliente c on c.id = i.cliente_id
			join unidade_texto ut on ut.id = i.unidade_id
		where i.corretor_id = ${corretorId} and i.estado = 'RECEBIDO'

		union all
		select 'UNIDADE_ESCOLHIDA', c.id, c.nome,
			'Cliente escolheu a unidade · pronto para iniciar', i.updated_at,
			'/dwhub/negociacoes/nova?cliente=' || c.id
		from interesse i join cliente c on c.id = i.cliente_id
		where i.corretor_id = ${corretorId} and i.estado = 'UNIDADE_ESCOLHIDA'

		union all
		select 'DOCUMENTO_DEVOLVIDO', c.id, c.nome,
			'Documento devolvido · ' || coalesce(d.motivo_devolucao, 'peça um novo ao cliente'), d.updated_at,
			'/dwhub/clientes/' || c.id || '/documentos'
		from documento d
			join negociacao n on n.id = d.negociacao_id
			join cliente c on c.id = d.cliente_id
		where n.corretor_id = ${corretorId} and d.situacao = 'DEVOLVIDO'

		union all
		select 'VISITA_AMANHA', c.id, c.nome,
			'Visita confirmada · ' || ut.texto, v.inicio_em,
			'/dwhub/interesses'
		from visita v
			join cliente c on c.id = v.cliente_id
			join unidade_texto ut on ut.id = v.unidade_id
		where v.corretor_id = ${corretorId} and v.estado = 'AGENDADA'
			and v.inicio_em between ${agora.toISOString()} and ${limiteDaVisita.toISOString()}

		union all
		select 'VISITA_A_CONFIRMAR', c.id, c.nome,
			'Visita a confirmar · ' || ut.texto, i.updated_at,
			'/dwhub/interesses'
		from interesse i
			join cliente c on c.id = i.cliente_id
			join unidade_texto ut on ut.id = i.unidade_id
		where i.corretor_id = ${corretorId} and i.estado = 'VISITA_AGENDADA'
			and not exists (select 1 from visita v where v.interesse_id = i.id and v.estado = 'AGENDADA')

		order by desde_em asc
	`)

	return rows.map(linha => ({
		tipo: linha.tipo,
		clienteId: linha.cliente_id,
		cliente: linha.cliente ?? 'Cliente sem nome',
		detalhe: linha.detalhe,
		desdeEm: data(linha.desde_em) as Date,
		href: linha.href,
	}))
}

export async function visaoGeralDoCorretor(
	agora: Date,
	corretorId: string,
): Promise<VisaoGeralDoCorretorLida> {
	const { inicio } = mesCivil(agora)
	const [contagens] = (
		await db.execute<{
			clientes: number
			novos_no_mes: number
			negociacoes_ativas: number
			aguardando_caixa: number
		}>(sql`
			select
				(select count(*) from cliente where corretor_id = ${corretorId}) as clientes,
				(select count(*) from cliente
					where corretor_id = ${corretorId} and created_at >= ${inicio.toISOString()}) as novos_no_mes,
				(select count(*) from negociacao
					where corretor_id = ${corretorId} and etapa not in ('IMOVEL_ENTREGUE', 'CANCELADA')) as negociacoes_ativas,
				(select count(*) from negociacao n join processo_caixa p on p.negociacao_id = n.id
					where n.corretor_id = ${corretorId}
						and n.etapa not in ('IMOVEL_ENTREGUE', 'CANCELADA')
						and p.etapa in ('DOCUMENTACAO_ENVIADA', 'EM_ANALISE')) as aguardando_caixa
		`)
	).rows

	const fila = await filaDoDia(corretorId, agora)
	const vencido = new Date(agora.getTime() - PRAZO_DE_CONTATO_MS)

	return {
		clientes: { total: Number(contagens?.clientes ?? 0), novosNoMes: Number(contagens?.novos_no_mes ?? 0) },
		negociacoes: {
			ativas: Number(contagens?.negociacoes_ativas ?? 0),
			aguardandoCaixa: Number(contagens?.aguardando_caixa ?? 0),
		},
		precisaDeVoce: {
			total: fila.length,
			vencendoHoje: fila.filter(item => item.tipo !== 'VISITA_AMANHA' && item.desdeEm < vencido).length,
		},
		fila: fila.slice(0, LINHAS_DA_FILA),
	}
}

/**
 * Para onde "Registrar" move o lead, um passo por vez. `EM_AVALIACAO` e `RECUPERADO` não têm
 * destino: o primeiro só sai por liberação ou encerramento, e o segundo é terminal.
 */
const PROXIMO_CONTATO: Record<EstadoNaFilaDoCorretor, EstadoNaFilaDoCorretor | null> = {
	NOVO: 'CONTATO_PENDENTE',
	CONTATO_PENDENTE: 'CONTATO_REALIZADO',
	CONTATO_REALIZADO: 'EM_AVALIACAO',
	EM_AVALIACAO: null,
	RECUPERADO: null,
	SEM_POSSIBILIDADE: 'CONTATO_PENDENTE',
}

/**
 * B02 · Meus leads. Mesma régua da A02 — quem já tem negociação viva não está "para recuperar" —
 * recortada na carteira, e com `SEM_POSSIBILIDADE` à vista, porque quem reabre o lead é o corretor.
 *
 * A aba escolhida filtra a lista e não a contagem: as abas precisam continuar mostrando quanto
 * existe em cada estado depois que uma delas é aberta.
 */
export async function leadsDoCorretor(
	corretorId: string,
	estado?: EstadoNaFilaDoCorretor,
): Promise<LeadsDoCorretorLidos> {
	const naFila = sql`
		c.corretor_id = ${corretorId}
		and l.estado = any(${sql.raw(`array[${ESTADOS_DA_FILA_DO_CORRETOR.map(e => `'${e}'`).join(',')}]`)})
		and not exists (
			select 1 from negociacao n
			where n.cliente_id = l.cliente_id and n.etapa not in ('IMOVEL_ENTREGUE', 'CANCELADA')
		)
	`

	const { rows } = await db.execute<{
		id: string
		cliente_id: string
		cliente: string | null
		cpf: string | null
		esperando_desde_em: string
		estado: EstadoNaFilaDoCorretor
	}>(sql`
		select l.id, l.cliente_id, c.nome as cliente, c.cpf, l.updated_at as esperando_desde_em, l.estado
		from lead l join cliente c on c.id = l.cliente_id
		where ${naFila} ${estado ? sql`and l.estado = ${estado}` : sql``}
		order by l.updated_at asc
	`)

	const { rows: totais } = await db.execute<{ estado: EstadoNaFilaDoCorretor; quantos: number }>(sql`
		select l.estado, count(*)::int as quantos
		from lead l join cliente c on c.id = l.cliente_id
		where ${naFila}
		group by l.estado
	`)

	const contagem = Object.fromEntries(ESTADOS_DA_FILA_DO_CORRETOR.map(e => [e, 0])) as Record<
		'TODOS' | EstadoNaFilaDoCorretor,
		number
	>
	contagem.TODOS = 0
	for (const linha of totais) {
		contagem[linha.estado] = Number(linha.quantos)
		contagem.TODOS += Number(linha.quantos)
	}

	return {
		contagem,
		leads: rows.map(linha => ({
			id: linha.id,
			clienteId: linha.cliente_id,
			cliente: linha.cliente ?? 'Cliente sem nome',
			cpf: mascararCpf(linha.cpf ?? ''),
			motivoDoBloqueio: null,
			esperandoDesdeEm: data(linha.esperando_desde_em) as Date,
			estado: linha.estado,
			// `RECUPERADO` já continuou; `SEM_POSSIBILIDADE` precisa voltar para a fila antes.
			podeLiberar: linha.estado !== 'SEM_POSSIBILIDADE' && linha.estado !== 'RECUPERADO',
			proximoContato: PROXIMO_CONTATO[linha.estado],
		})),
	}
}
