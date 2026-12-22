import { EstadoCivil, TipoRenda } from '@cliente/enums'
import type { SituacaoDocumento } from '@documento/enums'
import { TipoDocumento } from '@documento/enums'
import { chaveDoPareamento, devolucoesEmAberto, exigencias } from '@documento/objects'
import { financeiroAnda } from '@financeiro/objects/anda'
import { etapaAceitaSimulacao } from '@financiamento/entities'
import { MotivoDoFollowUp } from '@followup/enums'
import { diaNoNegocio } from '@followup/objects'
import { DONO_DO_FOLLOW_UP, RETOMADO } from '@followup/repositories'
import { mascararCpf } from '@hub/objects'
import { podeEncerrarSemPossibilidade } from '@lead/entities'
import type { EstadoLead } from '@lead/enums'
import { preAprovacaoPendenteSql } from '@negociacao/objects/exigirCreditoLiberado'
import { limiteDeArquivoVigenteMb, prazosVigentes } from '@regra/repositories'
import { alvoDescrito } from '@shared/db/alvoNoSql'
import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
import { motivoDoFollowUp, rotuloDocumento } from '@shared/notificacao/textos'
import { type SQL, sql } from 'drizzle-orm'
import {
	CREDITO_DA_LINHA,
	CREDITO_DO_PROCESSO,
	CTE_DO_PROCESSO_QUE_CONTA,
	ORDEM_DO_PROCESSO_QUE_CONTA,
} from './creditoNaCarteira'
import {
	assinaturaDoProcesso,
	creditoDoProcesso,
	simulacoesDoProcesso,
} from './DrizzleLeiturasDoCorrespondente'
import { filtroDaBuscaDeLeads } from './DrizzleLeiturasDoGerente'
import { anuncioDoEnvio, CONVERSA_DO_ENVIO, envioAguardando, LEAD_NA_FILA_DO_GERENTE } from './envioDoLead'
import {
	ABAS_DA_CARTEIRA_DO_CORRETOR,
	type AbaDaCarteiraDoCorretor,
	type AcaoDaNegociacaoDoCorretor,
	type AcaoDaNegociacaoDoGerente,
	type AssinaturaLida,
	type CarteiraDoCorretorLida,
	type CreditoNaCarteira,
	type DesistenciaAvisadaLida,
	ESTADOS_DA_FILA_DO_CORRETOR,
	type EstadoNaFilaDoCorretor,
	type EtapaDaNegociacaoLida,
	type EtapaDoCliente,
	type FinanciamentoDaNegociacaoLido,
	type InteressesDoCorretorLidos,
	type ItemDaFilaDoCorretor,
	type LeadsDoCorretorLidos,
	type ListaDeLeadsDoCorretor,
	type NovaNegociacaoLida,
	type PendenciaDoCorretorLida,
	type SimulacaoDoCorretorLida,
	type VisaoGeralDoCorretorLida,
} from './LeiturasDoHub'
import { lerPagina, ordemPelaEntrada, POR_PAGINA_DE_LEADS_E_CLIENTES } from './paginacao'

/**
 * As consultas das telas do corretor (B01–B10), fora de `DrizzleLeiturasDoHub` pela mesma razão
 * das do correspondente: o arquivo cabe na cabeça. O token continua um só, e a classe delega.
 *
 * Todo recorte é a carteira dele — `cliente.corretor_id` para cliente e lead, e o `corretor_id`
 * da própria linha para interesse, visita e negociação. O que não é dele volta vazio ou null.
 */

const DIA_MS = 24 * 60 * 60 * 1000

const ENCERRADAS = sql.raw(ETAPAS_ENCERRADAS.map(etapa => `'${etapa}'`).join(', '))
/** A B01 mostra seis itens; o resto fica atrás do "Ver tudo". */
const LINHAS_DA_FILA = 6
/** A visita entra na fila do dia quando começa nas próximas 36 h ("amanhã às 15 h", no pen). */
const JANELA_DA_VISITA_MS = 36 * 60 * 60 * 1000

const data = (valor: Date | string | null | undefined): Date | null => (valor ? new Date(valor) : null)

/** `array['A', 'B']::text[]` com os valores como parâmetros — o driver não liga array direto. */
const arrayDeTexto = (valores: readonly string[]) =>
	sql`array[${sql.join(
		valores.map(v => sql`${v}`),
		sql`, `,
	)}]::text[]`

/**
 * As devoluções **em aberto** dos clientes que `clientes` (uma subconsulta de ids) seleciona — o
 * mesmo pareamento um a um de `DocumentoRepository.findDevolvidosEmAberto` (`devolucoesEmAberto`,
 * em `documento/objects`), sobre a linha do tempo de documentos deles. Sem ele, a pendência do
 * corretor não fecha nunca: o reenvio é documento novo e o devolvido fica `DEVOLVIDO`.
 */
export async function devolucoesEmAbertoDe(clientes: SQL): Promise<string[]> {
	const { rows } = await db.execute<{
		id: string
		cliente_id: string
		tipo: string
		com_negociacao: boolean
		do_app: boolean
		situacao: string
		created_at: string | Date
		revisado_em: string | Date | null
		personalizado_id: string | null
	}>(sql`
		select d.id, d.cliente_id, d.tipo::text as tipo, d.negociacao_id is not null as com_negociacao,
			d.origem::text = 'APP' and d.negociacao_id is null as do_app,
			d.situacao::text as situacao, d.created_at, d.revisado_em, d.personalizado_id
		from documento d
		where d.cliente_id in (${clientes})
	`)
	return [
		...devolucoesEmAberto(
			rows.map(r => ({
				id: r.id,
				clienteId: r.cliente_id,
				tipo: chaveDoPareamento(r.tipo, r.personalizado_id),
				comNegociacao: r.com_negociacao,
				doApp: r.do_app,
				situacao: r.situacao as SituacaoDocumento,
				criadoEm: new Date(r.created_at).getTime(),
				devolvidoEm: r.situacao === 'DEVOLVIDO' && r.revisado_em ? new Date(r.revisado_em).getTime() : null,
			})),
		),
	]
}

/**
 * O nome do documento de alias `d` ("Comprovante de residência"), para a fila e a pendência dizerem
 * qual documento voltou, e não só "Documento devolvido" (anexo B, item 4).
 */
const NOME_DO_DOCUMENTO = sql.raw(
	`coalesce(d.nome_personalizado, case d.tipo::text ${Object.values(TipoDocumento)
		.map(tipo => `when '${tipo}' then '${rotuloDocumento(tipo).replaceAll("'", "''")}'`)
		.join(' ')} else 'Documento' end)`,
)

/** O documento de alias `d` é uma das devoluções em aberto. */
const umaDas = (abertas: readonly string[]) => sql`d.id::text = any(${arrayDeTexto(abertas)})`

/**
 * As exigências das duas levas por renda e estado civil (spec 2026-09-28-documentos-em-duas-levas e a
 * da task 105), como tabela para a carteira: nulo é o dado que o cliente ainda não declarou. Sai de
 * `exigencias`, a mesma regra da B09 e da sinalização, para as três nunca discordarem. A `leva` vai junto:
 * a segunda só é cobrada no envio ao banco, e a carteira só a conta na assinatura (review da task 105).
 */
const EXIGENCIAS_DO_PERFIL = sql.join(
	[null, ...Object.values(TipoRenda)].flatMap(renda =>
		[null, ...Object.values(EstadoCivil)].flatMap(estadoCivil =>
			(['PRIMEIRA', 'SEGUNDA'] as const).flatMap(leva =>
				exigencias(leva, { renda, estadoCivil }).map(
					e =>
						sql`(${renda}::text, ${estadoCivil}::text, ${leva}::text, ${e.tipo}::text, ${e.quantidade}::int)`,
				),
			),
		),
	),
	sql`, `,
)

const ABAS = Object.keys(ABAS_DA_CARTEIRA_DO_CORRETOR) as AbaDaCarteiraDoCorretor[]
const etapasDa = (aba: AbaDaCarteiraDoCorretor) => arrayDeTexto(ABAS_DA_CARTEIRA_DO_CORRETOR[aba])

/** Negociação viva do cliente do lead de alias `l`: a mesma régua da B02 e da A02. */
const NEGOCIACAO_VIVA_DO_LEAD = sql`exists (
	select 1 from negociacao n
	where n.cliente_id = l.cliente_id and n.etapa not in ('IMOVEL_ENTREGUE', 'CANCELADA')
)`

/**
 * O lead de alias `l` veio da página de captura: só ela grava o contato (`telefone`, `nome`) e o `link`
 * no lead (task 60). O do app e o do Hub têm o contato no cliente.
 */
const DA_CAPTURA = sql`(l.telefone is not null or l.link is not null)`

/** A jornada do cliente do lead de alias `l` está bloqueada pelo bureau (antes da task 58): a B02 a libera. */
const JORNADA_BLOQUEADA_DO_LEAD = sql`exists (
	select 1 from jornada j where j.cliente_id = l.cliente_id and j.estado = 'BLOQUEADO_CORRETOR'
)`

/**
 * O lead sem contato que vira item da fila do dia e leva à B02: o da captura e o da jornada bloqueada
 * pelo bureau (antes da task 58), que a B02 libera. Nunca o de quem já negocia (review da #183): desde a
 * task 60 o lead vivo não segura a negociação, e os dois coexistem.
 */
const LEAD_SEM_CONTATO_DA_FILA = sql`(
	l.estado in ('NOVO', 'CONTATO_PENDENTE')
	and not ${NEGOCIACAO_VIVA_DO_LEAD}
	and (${DA_CAPTURA} or ${JORNADA_BLOQUEADA_DO_LEAD})
)`

/**
 * O lead de alias `l` que a B02 resolve e que por isso não é "cliente novo" na fila do dia: o que já é
 * item de lead sem contato, e o em atendimento com a jornada bloqueada, que a B02 libera. O em
 * atendimento sem jornada bloqueada não é dela: o do Hub, que nasce sem jornada (task 60), não tem
 * "Liberar", e o do app, cuja jornada nasce na verificação do código (task 29, frente 3), só o tem nos
 * segundos entre o código e a 05, em `CPF_INFORMADO`. O `EM_AVALIACAO` nem "Registrar": é o cliente
 * novo, que leva ao cliente (re-review da #183).
 */
const LEAD_QUE_A_B02_RESOLVE = sql`(
	${LEAD_SEM_CONTATO_DA_FILA}
	or (l.estado in ('CONTATO_REALIZADO', 'EM_AVALIACAO') and ${JORNADA_BLOQUEADA_DO_LEAD})
)`

/** O motivo do follow-up de alias `f`, como a lista e o aviso o escrevem (`motivoDoFollowUp`). */
const MOTIVO_DO_FOLLOW_UP = sql.raw(
	`case f.motivo::text ${Object.values(MotivoDoFollowUp)
		.map(motivo => `when '${motivo}' then '${motivoDoFollowUp(motivo).replaceAll("'", "''")}'`)
		.join(' ')} else 'follow-up' end`,
)

/**
 * O follow-up vivo do cliente de alias `c` (task 71): ativo e não retomado. É ele que diz quando voltar
 * a falar com o cliente, então o cliente não é "cliente novo" enquanto espera.
 */
const FOLLOW_UP_VIVO_DO_CLIENTE = sql`exists (
	select 1 from follow_up f where f.cliente_id = c.id and f.estado = 'ATIVO' and not ${RETOMADO}
)`

/**
 * A fila do dia: tudo que espera uma ação do corretor, numa lista só.
 *
 * Cada pedaço traz o mesmo formato — tipo, cliente, detalhe, desde quando e para onde o clique
 * leva. A ordem é do mais antigo para o mais novo, que é o que põe o atrasado em cima.
 */
async function filaDoDia(corretorId: string, agora: Date): Promise<ItemDaFilaDoCorretor[]> {
	const limiteDaVisita = new Date(agora.getTime() + JANELA_DA_VISITA_MS)
	const hoje = diaNoNegocio(agora)
	const abertas = await devolucoesEmAbertoDe(
		sql`select cliente_id from negociacao where corretor_id = ${corretorId}`,
	)
	const { rows } = await db.execute<{
		tipo: ItemDaFilaDoCorretor['tipo']
		cliente_id: string
		cliente: string | null
		detalhe: string
		desde_em: string
		href: string
	}>(sql`
		-- O lead sem contato que a fila de leads (B02) resolve: o da captura e o da jornada bloqueada. O de
		-- entrada do app e do Hub é o cliente novo, abaixo (review da #183).
		select 'LEAD_SEM_CONTATO' as tipo, c.id as cliente_id, c.nome as cliente,
			case when ${DA_CAPTURA} then 'Lead sem contato desde a captura'
				else 'Lead sem contato · bloqueado na simulação' end as detalhe,
			l.created_at as desde_em,
			'/dwhub/leads' as href
		from lead l join cliente c on c.id = l.cliente_id
		where c.corretor_id = ${corretorId} and ${LEAD_SEM_CONTATO_DA_FILA}

		union all
		select 'INTERESSE_NOVO', c.id, c.nome,
			'Interesse em ' || ${alvoDescrito('e', 'u', 'i')} || ' · aguardando seu retorno', i.created_at,
			'/dwhub/interesses'
		from interesse i
			join cliente c on c.id = i.cliente_id
			join empreendimento e on e.id = i.empreendimento_id
			left join unidade u on u.id = i.unidade_id
		where i.corretor_id = ${corretorId} and i.estado = 'RECEBIDO'

		union all
		select 'UNIDADE_ESCOLHIDA', c.id, c.nome,
			'Cliente escolheu o imóvel · pronto para iniciar', i.updated_at,
			'/dwhub/negociacoes/nova?cliente=' || c.id
		from interesse i join cliente c on c.id = i.cliente_id
		where i.corretor_id = ${corretorId} and i.estado = 'UNIDADE_ESCOLHIDA'

		union all
		select 'DOCUMENTO_DEVOLVIDO', c.id, c.nome,
			${NOME_DO_DOCUMENTO} || ' · ' || coalesce(d.motivo_devolucao, 'peça um novo ao cliente'), d.updated_at,
			'/dwhub/clientes/' || c.id || '/documentos'
		from documento d
			left join negociacao n on n.id = d.negociacao_id
			join cliente c on c.id = d.cliente_id
		where ${umaDas(abertas)}
			and (
				n.corretor_id = ${corretorId}
				or (
					d.negociacao_id is null and exists (
						select 1 from negociacao na
						where na.cliente_id = d.cliente_id and na.corretor_id = ${corretorId}
							and na.etapa not in (${ENCERRADAS})
					)
				)
			)

		union all
		-- O pedido de documento personalizado ainda sem arquivo (task 89): é do corretor da negociação, que
		-- fala com o cliente. O devolvido entra acima, como as outras correções.
		select 'DOCUMENTO_PEDIDO', c.id, c.nome,
			'Documento pedido · ' || v.nome || ' · ' || v.descricao, v.created_at,
			'/dwhub/clientes/' || c.id || '/documentos'
		from documento_personalizado v
			join negociacao n on n.id = v.negociacao_id
			join cliente c on c.id = v.cliente_id
		where n.corretor_id = ${corretorId} and n.etapa not in (${ENCERRADAS})
			and not exists (
				select 1 from documento d
				where d.personalizado_id = v.id and d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO')
			)

		union all
		select 'VISITA_AMANHA', c.id, c.nome,
			'Visita confirmada · ' || ${alvoDescrito('e', 'u', 'vi')}, v.inicio_em,
			'/dwhub/interesses'
		from visita v
			join cliente c on c.id = v.cliente_id
			join interesse vi on vi.id = v.interesse_id
			join empreendimento e on e.id = v.empreendimento_id
			left join unidade u on u.id = v.unidade_id
		where v.corretor_id = ${corretorId} and v.estado = 'AGENDADA'
			and v.inicio_em between ${agora.toISOString()} and ${limiteDaVisita.toISOString()}

		union all
		select 'VISITA_A_CONFIRMAR', c.id, c.nome,
			'Visita a confirmar · ' || ${alvoDescrito('e', 'u', 'i')}, i.updated_at,
			'/dwhub/interesses'
		from interesse i
			join cliente c on c.id = i.cliente_id
			join empreendimento e on e.id = i.empreendimento_id
			left join unidade u on u.id = i.unidade_id
		where i.corretor_id = ${corretorId} and i.estado = 'VISITA_AGENDADA'
			and not exists (select 1 from visita v where v.interesse_id = i.id and v.estado = 'AGENDADA')

		union all
		-- O follow-up mensal que venceu (task 71), do corretor pela regra da decisão 4 — o de origem, que
		-- pode não ter o cliente na carteira. Leva à lista de follow-ups, onde se registra o contato. Desde
		-- o dia do contato, meia-noite em Fortaleza.
		select 'FOLLOW_UP', c.id, c.nome,
			'Follow-up · ' || ${MOTIVO_DO_FOLLOW_UP} || ' · fale com o cliente',
			f.proximo_contato_em::timestamp at time zone 'America/Fortaleza',
			'/dwhub/follow-ups'
		from follow_up f join cliente c on c.id = f.cliente_id
		where f.estado = 'ATIVO' and f.proximo_contato_em <= ${hoje}::date and not ${RETOMADO}
			and ${DONO_DO_FOLLOW_UP} = ${corretorId}::uuid

		union all
		-- Cliente da carteira que ainda não tem nada em andamento: o próximo passo é do corretor
		-- (registrar o interesse ou abrir a negociação). Teste de 28/09. Desde a task 60 todo cliente do
		-- app e do Hub nasce com lead, e é por aqui que ele aparece, em qualquer estado do lead (review e
		-- re-review da #183); fica de fora só o lead que a B02 resolve — o item acima e o em atendimento
		-- com a jornada bloqueada. Um lead por cliente (lead.cliente_id é unique): nunca duas linhas.
		select 'CLIENTE_NOVO', c.id, c.nome,
			'Cliente novo · registre o interesse ou abra a negociação', c.created_at,
			'/dwhub/clientes/' || c.id
		from cliente c
		where c.corretor_id = ${corretorId}
			and not exists (
				select 1 from interesse i
				where i.cliente_id = c.id and i.estado not in ('CONVERTIDO', 'NAO_SELECIONADO')
			)
			and not exists (
				select 1 from negociacao n where n.cliente_id = c.id and n.etapa not in (${ENCERRADAS})
			)
			and not exists (select 1 from lead l where l.cliente_id = c.id and ${LEAD_QUE_A_B02_RESOLVE})
			-- o cliente em follow-up espera a data dele (o item de cima), e não o contato de cliente novo
			and not ${FOLLOW_UP_VIVO_DO_CLIENTE}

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
	dias = 30,
): Promise<VisaoGeralDoCorretorLida> {
	const inicio = new Date(agora.getTime() - dias * DIA_MS)
	const [contagens] = (
		await db.execute<{
			clientes: number
			novos_no_periodo: number
			negociacoes_ativas: number
			aguardando_caixa: number
		}>(sql`
			select
				(select count(*) from cliente where corretor_id = ${corretorId}) as clientes,
				(select count(*) from cliente
					where corretor_id = ${corretorId} and created_at >= ${inicio.toISOString()}) as novos_no_periodo,
				(select count(*) from negociacao
					where corretor_id = ${corretorId} and etapa not in ('IMOVEL_ENTREGUE', 'CANCELADA')) as negociacoes_ativas,
				(select count(*) from negociacao n join processo_caixa p on p.negociacao_id = n.id
					where n.corretor_id = ${corretorId}
						and n.etapa not in ('IMOVEL_ENTREGUE', 'CANCELADA')
						and p.etapa in ('DOCUMENTACAO_ENVIADA', 'EM_ANALISE')) as aguardando_caixa
		`)
	).rows

	const fila = await filaDoDia(corretorId, agora)
	/** O prazo de contato da `G05` — o mesmo que a A02 usa. */
	const { leadSemContatoDias } = await prazosVigentes()
	const vencido = new Date(agora.getTime() - leadSemContatoDias * DIA_MS)

	return {
		clientes: {
			total: Number(contagens?.clientes ?? 0),
			novosNoPeriodo: Number(contagens?.novos_no_periodo ?? 0),
		},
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

/** As jornadas que o `LiberarContinuacao` destrava: a bloqueada pelo bureau e a parada no CPF (task 58). */
const JORNADA_A_LIBERAR: ReadonlySet<string> = new Set(['BLOQUEADO_CORRETOR', 'CPF_INFORMADO'])

/**
 * Liberar (task 18) só aparece onde há o que liberar: a jornada bloqueada pelo bureau (antes da task 58)
 * ou parada em `CPF_INFORMADO`, que o `LiberarContinuacao` destrava. Desde a task 60 todo cliente nasce
 * com lead e o lead vivo não segura a negociação: sem jornada (o Hub não cria; o app cria na verificação do
 * código desde a task 29, frente 3) liberar não destrava nada, e a rota responde `NADA_A_LIBERAR` (review da
 * #183). `RECUPERADO` já continuou; `SEM_POSSIBILIDADE` volta para a fila antes.
 */
function podeLiberar(estado: EstadoNaFilaDoCorretor, jornada: string | null): boolean {
	return (
		estado !== 'SEM_POSSIBILIDADE' &&
		estado !== 'RECUPERADO' &&
		jornada !== null &&
		JORNADA_A_LIBERAR.has(jornada)
	)
}

/**
 * B02 · Meus leads. Mesma régua da A02 — quem já tem negociação viva não está "para recuperar" —
 * recortada na carteira, e com `SEM_POSSIBILIDADE` à vista, porque quem reabre o lead é o corretor.
 *
 * A aba escolhida filtra a lista e não a contagem: as abas precisam continuar mostrando quanto
 * existe em cada estado depois que uma delas é aberta. A busca também, como na A02.
 *
 * Task 121: a lista vem de 10 em 10 com o total do recorte dela (aba e busca); sem `pagina`, a primeira.
 */
export async function leadsDoCorretor(
	agora: Date,
	corretorId: string,
	estado?: EstadoNaFilaDoCorretor,
	{ busca, lead, pagina = 1, ordem }: ListaDeLeadsDoCorretor = {},
): Promise<LeadsDoCorretorLidos> {
	/**
	 * A carteira do lead: a do cliente e, no lead da captura (sem cliente), a do responsável que aceitou o
	 * envio (task 63). Por isso o join com o cliente é `left`.
	 */
	const naFila = sql`
		coalesce(c.corretor_id, l.responsavel_id) = ${corretorId}
		and l.estado = any(${sql.raw(`array[${ESTADOS_DA_FILA_DO_CORRETOR.map(e => `'${e}'`).join(',')}]`)})
		and not ${NEGOCIACAO_VIVA_DO_LEAD}
	`

	type Linha = {
		id: string
		cliente_id: string | null
		cliente: string | null
		cpf: string | null
		telefone: string | null
		esperando_desde_em: string
		estado: EstadoNaFilaDoCorretor
		origem: string | null
		observacao: string | null
		jornada: string | null
	}
	const consulta = sql`
		select l.id, l.cliente_id, coalesce(c.nome, l.nome) as cliente, c.cpf,
			case when l.cliente_id is null then l.telefone end as telefone,
			l.updated_at as esperando_desde_em, l.estado, l.origem, l.observacao, j.estado as jornada
		from lead l
			left join cliente c on c.id = l.cliente_id
			left join jornada j on j.cliente_id = l.cliente_id
		where ${naFila} ${estado ? sql`and l.estado = ${estado}` : sql``} ${filtroDaBuscaDeLeads(busca)}
			${lead ? sql`and l.id = ${lead}` : sql``}
	`
	// sem ordem, o mais parado primeiro; o desempate por id: sem ele, dois leads no mesmo instante trocam de
	// lugar entre duas páginas. Com ordem (o botão da B02), pela entrada do lead.
	const ordenada = ordem ? ordemPelaEntrada(ordem) : sql`l.updated_at asc, l.id asc`
	const { linhas: rows, pagina: lida } = await lerPagina<Linha>(
		consulta,
		sql`order by ${ordenada}`,
		pagina,
		POR_PAGINA_DE_LEADS_E_CLIENTES,
	)

	const { rows: totais } = await db.execute<{ estado: EstadoNaFilaDoCorretor; quantos: number }>(sql`
		select l.estado, count(*)::int as quantos
		from lead l left join cliente c on c.id = l.cliente_id
		where ${naFila}
		group by l.estado
	`)

	/**
	 * Os envios do Gerente esperando o aceite dele (task 63): sem resposta, antes do prazo pelo relógio desta
	 * leitura, e com o lead ainda na fila do Gerente — a régua do `AceitarLead`, para a tela não oferecer um
	 * "Aceitar" que responde 409.
	 */
	const { rows: enviados } = await db.execute<{
		envio_id: string
		lead_id: string
		cliente: string | null
		origem: string | null
		enviado_por: string
		expira_em: string
		interesse: string | null
		anuncio_titulo: string | null
		anuncio: string | null
	}>(sql`
		select e.id as envio_id, l.id as lead_id, coalesce(c.nome, l.nome) as cliente, l.origem,
			g.nome as enviado_por, e.expira_em,
			conversa_do_envio.interesse, conversa_do_envio.anuncio_titulo, l.anuncio
		from envio_de_lead e
			join lead l on l.id = e.lead_id
			left join cliente c on c.id = l.cliente_id
			join usuario g on g.id = e.enviado_por
			${CONVERSA_DO_ENVIO}
		where e.corretor_id = ${corretorId} and ${envioAguardando(agora)} and ${LEAD_NA_FILA_DO_GERENTE}
		order by e.expira_em asc, e.id asc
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
		pagina: lida,
		leads: rows.map(linha => ({
			id: linha.id,
			clienteId: linha.cliente_id,
			cliente: linha.cliente ?? 'Cliente sem nome',
			// '' e não null: o site de antes faz `cpf.replace` na busca, e quebrava (review da #189)
			cpf: linha.cpf ? mascararCpf(linha.cpf) : '',
			telefone: linha.telefone,
			// o "Crédito reprovado na consulta" saiu com o Serasa (task 58); o campo fica pelo contrato
			motivoDoBloqueio: null,
			esperandoDesdeEm: data(linha.esperando_desde_em) as Date,
			estado: linha.estado,
			origem: linha.origem,
			observacao: linha.observacao,
			podeLiberar: podeLiberar(linha.estado, linha.jornada),
			podeEncerrar: podeEncerrarSemPossibilidade(linha.estado as EstadoLead),
			proximoContato: PROXIMO_CONTATO[linha.estado],
		})),
		enviados: enviados.map(e => ({
			envioId: e.envio_id,
			leadId: e.lead_id,
			cliente: e.cliente ?? 'Cliente sem nome',
			origem: e.origem,
			enviadoPor: e.enviado_por,
			expiraEm: data(e.expira_em) as Date,
			procura: e.interesse?.trim() || null,
			anuncio: anuncioDoEnvio(e.anuncio_titulo, e.anuncio),
		})),
	}
}

/**
 * B04 · Meus clientes. A etapa é a mesma redução da A03, com três refinamentos que o pen pede e
 * o domínio sabe responder:
 *
 * - `SEM_CONTATO`: cliente sem interesse nem negociação cujo lead ninguém atendeu ainda;
 * - `TROCA_SOLICITADA`: há pedido de troca pendente — pedido aberto vence tudo, como na A05;
 * - `DOCUMENTOS`: a negociação vive, mas o processo ainda espera papel (devolvido ou ausente).
 *
 * As abas saem dessa mesma etapa, de propósito: o que a tabela mostra e o que a aba conta não
 * podem discordar.
 */
const carteiraDe = (corretorId: string, abertas: readonly string[]) => sql`
	with ${CTE_DO_PROCESSO_QUE_CONTA},
	neg as (
		select distinct on (n.cliente_id)
			n.id, n.cliente_id, n.corretor_id, n.etapa, n.unidade_id, n.empreendimento_id, n.preferencia_andar,
			n.correspondente_id, n.updated_at,
			p.etapa as processo_etapa,
			-- task 72: a etiqueta do crédito, pelo processo que conta (a mesma régua da A03)
			${CREDITO_DO_PROCESSO} as credito_do_processo,
			exists (
				select 1 from solicitacao s
				where s.negociacao_id = n.id and s.estado = 'PENDENTE' and s.tipo = 'TROCA_DE_UNIDADE'
			) as troca_pendente,
			exists (
				select 1 from documento d
				where (
						d.negociacao_id = n.id
						or (d.negociacao_id is null and d.cliente_id = n.cliente_id and n.etapa not in (${ENCERRADAS}))
					)
					and ${umaDas(abertas)}
			) or exists (
				select 1 from (values ${EXIGENCIAS_DO_PERFIL}) as e(renda, estado_civil, leva, tipo, quantidade)
				join cliente c on c.id = n.cliente_id
				where e.renda is not distinct from c.renda_tipo::text
					and e.estado_civil is not distinct from c.estado_civil::text
					-- a segunda leva é do envio ao banco: antes da assinatura, o cliente não a espera
					and (e.leva = 'PRIMEIRA' or p.etapa = 'AGUARDANDO_ASSINATURA')
					-- o que chegou, como o oQueFalta e o próximo passo (review do Codex na #297): o envio que não
					-- terminou e o abandonado não ocupam a vaga, e o documento do onboarding (sem negociação) ocupa
					and (
						select count(*) from documento d
						where d.cliente_id = n.cliente_id
							and (d.negociacao_id = n.id or d.negociacao_id is null)
							and d.tipo::text = e.tipo
							and d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO')
					) < e.quantidade
			) as espera_documento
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
	sem_contato as (
		select distinct l.cliente_id from lead l where l.estado in ('NOVO', 'CONTATO_PENDENTE')
	),
	carteira as (
		select
			c.id,
			coalesce(c.nome, 'Cliente sem nome') as nome,
			c.cpf,
			c.telefone,
			-- o alvo da negociação, ou o do interesse sem ela (task 93: o empreendimento com a preferência)
			case when neg.cliente_id is null then int.unidade_id else neg.unidade_id end as unidade_id,
			case when neg.cliente_id is null then int.empreendimento_id else neg.empreendimento_id end as empreendimento_id,
			case when neg.cliente_id is null then int.preferencia_andar else neg.preferencia_andar end as preferencia_andar,
			neg.correspondente_id,
			case when neg.corretor_id = ${corretorId} then neg.id end as negociacao_id,
			neg.credito_do_processo,
			greatest(c.updated_at, neg.updated_at, int.updated_at) as atualizado_em,
			case
				when neg.etapa = 'IMOVEL_ENTREGUE' then 'IMOVEL_ENTREGUE'
				when neg.etapa = 'CONTRATO_ASSINADO' then 'CONTRATO_ASSINADO'
				when neg.troca_pendente then 'TROCA_SOLICITADA'
				when neg.processo_etapa = 'INCONFORME' then 'INCONFORME'
				when neg.processo_etapa = 'CONFORME' then 'CONFORME'
				when neg.espera_documento then 'DOCUMENTOS'
				when neg.processo_etapa = 'SIMULACAO' then 'SIMULACAO_PRONTA'
				when neg.processo_etapa is not null or neg.etapa = 'FINANCIAMENTO_EM_ANDAMENTO' then 'FINANCIAMENTO'
				when neg.etapa is not null then 'NEGOCIACAO_INICIADA'
				when int.estado = 'UNIDADE_ESCOLHIDA' then 'UNIDADE_ESCOLHIDA'
				when int.estado = 'VISITA_AGENDADA' then 'VISITA_AGENDADA'
				when int.estado is not null then 'INTERESSE_RECEBIDO'
				when sem_contato.cliente_id is not null then 'SEM_CONTATO'
				else 'SEM_NEGOCIACAO'
			end as etapa
		from cliente c
		left join neg on neg.cliente_id = c.id
		left join int on int.cliente_id = c.id
		left join sem_contato on sem_contato.cliente_id = c.id
		where c.corretor_id = ${corretorId}
	)
`

/**
 * A busca da B04, no servidor (anexo B, item 33): antes era local, sobre as 50 linhas lidas, e
 * comparava o CPF mascarado. Nome por trecho, sem diferença de maiúsculas; CPF pelos dígitos. `%` e
 * `_` são letras, não curingas do `ilike`.
 */
/** O texto como trecho do `ilike`/`like`: `%` e `_` digitados são letras, não curingas. */
export const trecho = (valor: string) => `%${valor.replace(/[\\%_]/g, c => `\\${c}`)}%`

export function filtroDaBusca(busca: string | undefined): SQL {
	const texto = busca?.trim() ?? ''
	if (!texto) return sql``
	const literal = trecho
	const digitos = texto.replace(/\D/g, '')
	return sql`and (
		carteira.nome ilike ${literal(texto)}
		${digitos.length >= 3 ? sql`or carteira.cpf like ${literal(digitos)}` : sql``}
	)`
}

export async function carteiraDoCorretor(
	corretorId: string,
	aba?: AbaDaCarteiraDoCorretor,
	busca?: string,
	etapa?: EtapaDoCliente,
	pagina = 1,
): Promise<CarteiraDoCorretorLida> {
	const abertas = await devolucoesEmAbertoDe(
		sql`select cliente_id from negociacao where corretor_id = ${corretorId}`,
	)
	const [contagens] = (
		await db.execute<Record<'TODOS' | AbaDaCarteiraDoCorretor, number>>(sql`
			${carteiraDe(corretorId, abertas)}
			select count(*)::int as "TODOS",
				${sql.join(
					ABAS.map(
						nome =>
							sql`count(*) filter (where etapa = any(${etapasDa(nome)}))::int as ${sql.identifier(nome)}`,
					),
					sql`, `,
				)}
			from carteira
		`)
	).rows

	// task 42: a página, com o total do recorte (aba, etapa e busca) e o desempate por id
	const { linhas: rows, pagina: lida } = await lerPagina<{
		id: string
		nome: string
		cpf: string
		telefone: string | null
		unidade: string | null
		correspondente: string | null
		atualizado_em: string
		etapa: EtapaDoCliente
		negociacao_id: string | null
		credito: CreditoNaCarteira | null
	}>(
		sql`
		${carteiraDe(corretorId, abertas)}
		select carteira.id, carteira.nome, carteira.cpf, carteira.telefone, carteira.etapa, carteira.atualizado_em,
			carteira.negociacao_id, ${CREDITO_DA_LINHA} as credito,
			case when e.id is null then null else ${alvoDescrito('e', 'u', 'carteira')} end as unidade,
			correspondente.nome as correspondente
		from carteira
		left join unidade u on u.id = carteira.unidade_id
		left join empreendimento e on e.id = carteira.empreendimento_id
		left join usuario correspondente on correspondente.id = carteira.correspondente_id
		where true
			${aba ? sql`and carteira.etapa = any(${etapasDa(aba)})` : sql``}
			${etapa ? sql`and carteira.etapa = ${etapa}` : sql``}
			${filtroDaBusca(busca)}`,
		sql`order by carteira.atualizado_em desc, carteira.id`,
		pagina,
		POR_PAGINA_DE_LEADS_E_CLIENTES,
	)

	return {
		contagem: contagens as CarteiraDoCorretorLida['contagem'],
		pagina: lida,
		clientes: rows.map(linha => ({
			id: linha.id,
			nome: linha.nome,
			cpf: mascararCpf(linha.cpf),
			unidade: linha.unidade,
			correspondente: linha.correspondente,
			atualizadoEm: data(linha.atualizado_em) as Date,
			etapa: linha.etapa,
			telefone: linha.telefone,
			negociacaoId: linha.negociacao_id,
			credito: linha.credito,
		})),
	}
}

/**
 * B05 · Interesses. Uma linha por interesse da carteira, com a visita viva junto — é ela que a
 * B11 reagenda e a B13 cancela, e buscá-la aqui evita que a tela peça de novo por linha.
 *
 * Visita encerrada (cancelada, realizada, não compareceu) não conta: o interesse volta a poder
 * marcar. O estado do interesse pode continuar `VISITA_AGENDADA` — quem decide o que a linha
 * oferece é a visita viva, não o rótulo.
 */
export async function interessesDoCorretor(
	corretorId: string,
	encerrados = false,
	empreendimentoId?: string,
): Promise<InteressesDoCorretorLidos> {
	const estados = encerrados
		? arrayDeTexto(['CONVERTIDO', 'NAO_SELECIONADO'])
		: arrayDeTexto(['RECEBIDO', 'CONTATO_REALIZADO', 'VISITA_AGENDADA', 'UNIDADE_ESCOLHIDA'])

	const { rows } = await db.execute<{
		id: string
		cliente_id: string
		cliente: string | null
		unidade: string
		unidade_id: string | null
		preferencia_andar: string | null
		metragem: string | null
		valor: string | null
		desde_em: string
		estado: InteressesDoCorretorLidos['interesses'][number]['estado']
		visita_id: string | null
		inicio_em: string | null
		fim_em: string | null
		local: string | null
		novos: number
	}>(sql`
		select i.id, c.id as cliente_id, c.nome as cliente, u.id as unidade_id, i.updated_at as desde_em,
			i.estado, i.preferencia_andar,
			${alvoDescrito('e', 'u', 'i')} as unidade,
			-- sem unidade (task 93), o valor do empreendimento e nenhuma metragem
			u.metragem, coalesce(u.valor, e.valor) as valor,
			v.id as visita_id, v.inicio_em, v.fim_em, v.local,
			count(*) filter (where i.estado = 'RECEBIDO') over () as novos
		from interesse i
			join cliente c on c.id = i.cliente_id
			left join unidade u on u.id = i.unidade_id
			join empreendimento e on e.id = i.empreendimento_id
			left join lateral (
				select v.id, v.inicio_em, v.fim_em, v.local
				from visita v
				where v.interesse_id = i.id and v.estado = 'AGENDADA'
				order by v.inicio_em asc
				limit 1
			) v on true
		where i.corretor_id = ${corretorId} and i.estado::text = any(${estados})
			${empreendimentoId ? sql`and e.id = ${empreendimentoId}` : sql``}
		order by i.updated_at asc
	`)

	const { rows: empreendimentos } = await db.execute<{ id: string; nome: string }>(sql`
		select distinct e.id, e.nome
		from interesse i
			join empreendimento e on e.id = i.empreendimento_id
		where i.corretor_id = ${corretorId} and i.estado::text = any(${estados})
		order by e.nome
	`)

	return {
		novos: Number(rows[0]?.novos ?? 0),
		empreendimentos,
		interesses: rows.map(linha => ({
			id: linha.id,
			clienteId: linha.cliente_id,
			cliente: linha.cliente ?? 'Cliente sem nome',
			unidade: linha.unidade,
			unidadeId: linha.unidade_id,
			preferenciaAndar: linha.preferencia_andar,
			metragem: linha.metragem,
			valor: linha.valor,
			desdeEm: data(linha.desde_em) as Date,
			estado: linha.estado,
			visita: linha.visita_id
				? {
						id: linha.visita_id,
						inicioEm: data(linha.inicio_em) as Date,
						fimEm: data(linha.fim_em) as Date,
						local: linha.local as string,
					}
				: null,
		})),
	}
}

/**
 * B07 · Nova negociação: as unidades em que este cliente já manifestou interesse, com o estado de
 * cada uma no momento da leitura.
 *
 * `disponivel` aqui é informação, não garantia: entre a tela e o `IniciarNegociacao` outro corretor
 * pode bloquear a mesma unidade, e é exatamente essa corrida que a B12 mostra. Quem decide é o
 * usecase, dentro da transação.
 */
export async function novaNegociacao(
	corretorId: string | undefined,
	clienteId: string,
	/** A identidade ligada: o cliente do app espera a pré-aprovação (task 29, frente 4). */
	travaDoApp = false,
): Promise<NovaNegociacaoLida | null> {
	const { rows: donos } = await db.execute<{
		nome: string | null
		credito_pendente: boolean
		pre_aprovacao_pendente: boolean
	}>(sql`
		select c.nome, (
			-- a jornada bloqueada pelo bureau antes da task 58; a CPF_INFORMADO não trava mais, e o lead
			-- vivo também não, desde a task 60 (exigirCreditoLiberado)
			exists (
				select 1 from jornada j
				where j.cliente_id = c.id and j.estado = 'BLOQUEADO_CORRETOR'
			)
		) as credito_pendente,
		${preAprovacaoPendenteSql('c.id', travaDoApp)} as pre_aprovacao_pendente
		from cliente c where c.id = ${clienteId} ${corretorId ? sql`and c.corretor_id = ${corretorId}` : sql``}
	`)
	const dono = donos[0]
	if (!dono) return null

	const { rows } = await db.execute<{
		interesse_id: string
		unidade_id: string | null
		preferencia_andar: string | null
		unidade: string
		andar: number | null
		quartos: number | null
		metragem: string | null
		valor: string | null
		estado: string | null
		estado_interesse: string
		em_negociacao: boolean
		publicado: boolean
	}>(sql`
		select i.id as interesse_id, u.id as unidade_id, i.preferencia_andar,
			${alvoDescrito('e', 'u', 'i')} as unidade,
			-- sem unidade (task 93), o valor do empreendimento e nenhum estado de estoque: nada fica preso
			u.andar, u.quartos, u.metragem, coalesce(u.valor, e.valor) as valor, u.estado::text as estado,
			i.estado::text as estado_interesse, e.publicado,
			u.id is not null and exists (
				select 1 from negociacao n
				where n.unidade_id = u.id and n.etapa not in ('IMOVEL_ENTREGUE', 'CANCELADA')
			) as em_negociacao
		from interesse i
			left join unidade u on u.id = i.unidade_id
			join empreendimento e on e.id = i.empreendimento_id
		where i.cliente_id = ${clienteId}
			and i.estado not in ('CONVERTIDO', 'NAO_SELECIONADO')
		order by i.updated_at desc
	`)

	return {
		clienteId,
		cliente: dono.nome ?? 'Cliente sem nome',
		preAprovacaoPendente: dono.pre_aprovacao_pendente,
		opcoes: rows.map(linha => {
			/**
			 * A unidade fala primeiro (é o que o corretor não resolve); depois o crédito; depois o
			 * interesse: o `IniciarNegociacao` só aceita `UNIDADE_ESCOLHIDA`, e marcar outro como
			 * escolhível dava 409 no "Confirmar bloqueio" (anexo B, item 2).
			 *
			 * Lead não liberado é a trava do `exigirCreditoLiberado`, que o `IniciarNegociacao` cobra
			 * (item 19). Vem depois da unidade (review da #133): a liberação não destrava a unidade
			 * vendida ou em outra negociação, e o motivo da liberação escondia o bloqueio de vez.
			 *
			 * Fora de venda é o empreendimento que o Gerente não publicou, ou tirou de venda depois do
			 * interesse: o `IniciarNegociacao` recusa (decisões da supertask de 29/09, item 3).
			 */
			const motivo = linha.em_negociacao
				? 'Em negociação com outro cliente'
				: linha.estado !== null && linha.estado !== 'DISPONIVEL'
					? (MOTIVO_DA_UNIDADE[linha.estado] ?? 'Indisponível')
					: !linha.publicado
						? 'Fora de venda'
						: dono.pre_aprovacao_pendente
							? 'Pré-aprovação do app pendente'
							: dono.credito_pendente
								? 'Lead não liberado'
								: linha.estado_interesse !== 'UNIDADE_ESCOLHIDA'
									? 'Cliente ainda não escolheu'
									: null
			return {
				interesseId: linha.interesse_id,
				unidadeId: linha.unidade_id,
				preferenciaAndar: linha.preferencia_andar,
				unidade: linha.unidade,
				andar: linha.andar === null ? null : Number(linha.andar),
				quartos: linha.quartos === null ? null : Number(linha.quartos),
				metragem: linha.metragem,
				valor: linha.valor,
				disponivel: motivo === null,
				motivo,
			}
		}),
	}
}

/** Como a B07 chama cada estado de unidade que não é `DISPONIVEL`. */
const MOTIVO_DA_UNIDADE: Record<string, string> = {
	EM_NEGOCIACAO: 'Em negociação com outro cliente',
	RESERVADA: 'Reservada',
	VENDIDA: 'Vendida',
	BLOQUEADA: 'Bloqueada',
}

/**
 * O que a B08 e a C04 do corretor oferecem (task 66, decisão 8 da reunião de 29/09): "Cadastrar
 * simulação" pela regra que o `RegistrarSimulacao` cobra — o processo antes do aceite
 * (`etapaAceitaSimulacao`, a mesma do `ProcessoCaixa`) e a negociação ativa (`carregarProcesso` recusa
 * a encerrada com `NEGOCIACAO_ENCERRADA`). A leitura não oferece o que a escrita vai recusar.
 */
/**
 * O que a A06 do Gerente oferece (task 65): a análise de crédito, com a negociação ativa e o processo
 * nos documentos recebidos — a regra de etapa que `ProcessoCaixa.registrarAnaliseDeCredito` cobra. Desde a
 * task 105 o registro também espera a primeira leva aprovada pelo correspondente (`conferirLevas`), e a
 * leitura não olha documento: a recusa diz que falta a aprovação, e só o correspondente aprova.
 */
export function acoesDoGerente(
	etapaDaNegociacao: string,
	etapaDoProcesso: string | null,
	etapaDoFinanceiro: string | null = null,
): AcaoDaNegociacaoDoGerente[] {
	const ativa = !(ETAPAS_ENCERRADAS as readonly string[]).includes(etapaDaNegociacao)
	const acoes: AcaoDaNegociacaoDoGerente[] = []
	if (ativa && etapaDoProcesso === 'DOCUMENTOS_RECEBIDOS')
		acoes.push('REGISTRAR_ANALISE_DE_CREDITO', 'ANEXOS_DA_ANALISE')
	// O financeiro anda depois da entrega do imóvel, e não na cancelada (task 69): a regra é a dele.
	if (etapaDoFinanceiro !== null && financeiroAnda(etapaDoFinanceiro, etapaDaNegociacao))
		acoes.push('REGISTRAR_FINANCEIRO')
	return acoes
}

export function acoesDoCorretor(
	etapaDaNegociacao: string,
	etapaDoProcesso: string | null,
	assinatura: AssinaturaLida | null = null,
): AcaoDaNegociacaoDoCorretor[] {
	const ativa = !(ETAPAS_ENCERRADAS as readonly string[]).includes(etapaDaNegociacao)
	if (!ativa || etapaDoProcesso === null) return []
	const acoes: AcaoDaNegociacaoDoCorretor[] = []
	if (etapaAceitaSimulacao(etapaDoProcesso)) acoes.push('CADASTRAR_SIMULACAO')
	/**
	 * A etapa de assinatura (task 03): o formulário que o correspondente liberou, para imprimir, e a
	 * entrevista da renda informal, pela regra de `ProcessoCaixa.registrarEntrevista`. Desde a task 88, o
	 * assinado com o PDF, pela regra de `ProcessoCaixa.registrarAssinadoRecebido`: com o formulário
	 * liberado, até alguém registrar.
	 */
	if (etapaDoProcesso === 'AGUARDANDO_ASSINATURA' && assinatura) {
		if (assinatura.formularioEm) acoes.push('BAIXAR_FORMULARIO')
		if (assinatura.pedeEntrevista && !assinatura.entrevistaEm) acoes.push('REGISTRAR_ENTREVISTA')
		if (assinatura.formularioEm && !assinatura.assinadoEm) acoes.push('REGISTRAR_ASSINADO')
	}
	return acoes
}

/**
 * C04 pelo corretor (task 66): o processo de uma negociação da carteira dele — o mesmo recorte de
 * `negociacaoEhDele` e do `carregarProcesso` que as escritas usam. De outra carteira, null.
 */
export async function simulacaoDoCorretor(
	id: string,
	corretorId?: string,
): Promise<SimulacaoDoCorretorLida | null> {
	const [p] = (
		await db.execute<{
			id: string
			negociacao_id: string
			negociacao_etapa: string
			cliente: string
			protocolo: string | null
			etapa: string
			unidade: string
		}>(sql`
			select p.id, n.id as negociacao_id, n.etapa::text as negociacao_etapa,
				coalesce(c.nome, 'Cliente sem nome') as cliente, p.protocolo, p.etapa::text as etapa,
				${alvoDescrito('e', 'u', 'n')} as unidade
			from processo_caixa p
			join negociacao n on n.id = p.negociacao_id
			join cliente c on c.id = n.cliente_id
			left join unidade u on u.id = n.unidade_id
			join empreendimento e on e.id = n.empreendimento_id
			where p.id = ${id} ${corretorId ? sql`and n.corretor_id = ${corretorId}` : sql``}
		`)
	).rows
	if (!p) return null
	return {
		processo: {
			id: p.id,
			negociacaoId: p.negociacao_id,
			cliente: p.cliente,
			protocolo: p.protocolo,
			unidade: p.unidade,
		},
		acoes: acoesDoCorretor(p.negociacao_etapa, p.etapa),
		limiteDeArquivoMb: await limiteDeArquivoVigenteMb(),
		simulacoes: await simulacoesDoProcesso(p.id),
	}
}

/** O recorte da B08: negociação fora da carteira responde o mesmo que negociação que não existe. */
export async function negociacaoEhDele(corretorId: string, id: string): Promise<boolean> {
	const { rows } = await db.execute<{ um: number }>(sql`
		select 1 as um from negociacao where id = ${id} and corretor_id = ${corretorId}
	`)
	return rows.length > 0
}

/**
 * O último aviso de desistência da negociação (task 44, item 1), de qualquer autor: a B08 diz que já
 * avisou e o botão vira "Avisar de novo". É leitura da trilha, não estado da negociação (decisão 7a).
 */
export async function desistenciaAvisada(
	negociacaoId: string,
	leitorId: string,
): Promise<DesistenciaAvisadaLida | null> {
	const { rows } = await db.execute<{ em: string | Date; por: string | null; autorId: string | null }>(sql`
		select e.em, e.autor_nome as por, e.autor_id as "autorId"
		from evento_auditoria e
		where e.entidade = 'negociacao' and e.entidade_id = ${negociacaoId} and e.acao = 'avisar_desistencia'
		order by e.em desc, e.id desc
		limit 1
	`)
	const aviso = rows[0]
	if (!aviso) return null
	return {
		em: new Date(aviso.em),
		por: aviso.por ?? 'Alguém da equipe',
		peloLeitor: aviso.autorId === leitorId,
	}
}

/**
 * A etapa crua da negociação e o telefone do cliente — o que a B08 precisa para decidir os botões
 * e montar o WhatsApp (fase 1E). A negociação existe: `negociacaoEhDele` já respondeu.
 */
export async function etapaETelefone(
	negociacaoId: string,
): Promise<{ etapa: EtapaDaNegociacaoLida; telefone: string | null }> {
	const { rows } = await db.execute<{ etapa: EtapaDaNegociacaoLida; telefone: string | null }>(sql`
		select n.etapa::text as etapa, c.telefone
		from negociacao n join cliente c on c.id = n.cliente_id
		where n.id = ${negociacaoId}
	`)
	const linha = rows[0]
	if (!linha) throw new Error(`negociação ${negociacaoId} sumiu entre a checagem e a leitura`)
	return linha
}

/**
 * Os dois blocos que só a B08 mostra: o que o correspondente registrou no processo vivo, e a
 * pendência aberta com o corretor.
 *
 * Pendência é documento devolvido **em aberto** — da negociação ou, sem negociação, do onboarding
 * do cliente dela, se ela estiver ativa (fora dela não há onde reanexar). É o "Solicitar correção"
 * da C03, e a única coisa no domínio que espera uma ação do corretor dentro da negociação. Quando
 * houver outra fonte, ela entra aqui.
 */
export async function financiamentoEPendencia(negociacaoId: string): Promise<{
	financiamento: FinanciamentoDaNegociacaoLido | null
	pendencia: PendenciaDoCorretorLida | null
}> {
	const { rows: processos } = await db.execute<{
		processo_id: string
		etapa: FinanciamentoDaNegociacaoLido['etapa']
		atualizado_em: string
		correspondente: string | null
		correspondente_whatsapp: string | null
		parcela_estimada: string | null
		entrada: string | null
		simulacao_id: string | null
		registrada_em: string | null
		tem_pdf: boolean | null
		data_simulacao: string | null
	}>(sql`
		select p.id as processo_id, p.etapa, p.atualizado_em, u.nome as correspondente,
			u.whatsapp as correspondente_whatsapp, s.parcela_estimada, s.entrada,
			s.id as simulacao_id, s.registrada_em, s.pdf_chave is not null as tem_pdf, s.data_simulacao::text as data_simulacao
		from processo_caixa p
			join negociacao n on n.id = p.negociacao_id
			left join usuario u on u.id = n.correspondente_id
			left join lateral (
				select s.id, s.registrada_em, s.parcela_estimada, s.entrada, s.pdf_chave, s.data_simulacao from simulacao s
				where s.processo_id = p.id order by s.registrada_em desc, s.id desc limit 1
			) s on true
		-- O processo em conformidade continua no painel: é dali que o corretor registra o contrato, e
		-- depois dele o corretor segue vendo correspondente, parcela e o PDF da simulação (achado 7 do
		-- E2E do percurso; decisões da supertask de 29/09, item 4). O crédito não aprovado também
		-- (task 65): o corretor lê ali o resultado e a condição. Só a negociação cancelada os tira.
		where p.negociacao_id = ${negociacaoId}
			and (p.encerrado_em is null or (p.etapa in ('CONFORME', 'CREDITO_NAO_APROVADO') and n.etapa <> 'CANCELADA'))
		-- a ordem da situação da A05 e da carteira: no empate do instante, o painel e a situação contam o
		-- mesmo processo (segundo review da #192)
		order by ${ORDEM_DO_PROCESSO_QUE_CONTA}
		limit 1
	`)
	const p = processos[0]

	// Só no processo INCONFORME, como a fila do corretor (`listarExigenciasAbertasDoCorretor`): a
	// correção que a conformidade atropelou antes da recusa (CORRECAO_EM_ABERTO) segue aberta num
	// processo CONFORME, e "Corrigido" tomaria o lugar de "Registrar contrato" (anexo B, item 35).
	const inconformidade =
		p?.etapa === 'INCONFORME'
			? (
					await db.execute<{ id: string; descricao: string; recebido_em: string }>(sql`
					select id, descricao, recebido_em from retorno_caixa
					where processo_id = ${p.processo_id} and abre_pendencia and resolvido_em is null
					order by recebido_em desc, id desc limit 1
				`)
				).rows[0]
			: undefined

	const abertas = await devolucoesEmAbertoDe(
		sql`select cliente_id from negociacao where id = ${negociacaoId}`,
	)
	const { rows: pendencias } = await db.execute<{
		id: string
		motivo_devolucao: string | null
		updated_at: string
		devolvido_por: string | null
		documento: string
	}>(sql`
		select d.id, d.motivo_devolucao, d.updated_at, u.nome as devolvido_por, ${NOME_DO_DOCUMENTO} as documento
		from documento d
			left join usuario u on u.id = d.revisado_por
		where (
				d.negociacao_id = ${negociacaoId}
				or (
					d.negociacao_id is null and exists (
						select 1 from negociacao na
						where na.id = ${negociacaoId} and na.cliente_id = d.cliente_id and na.etapa not in (${ENCERRADAS})
					)
				)
			)
			and ${umaDas(abertas)}
		order by d.updated_at desc
		limit 1
	`)
	const d = pendencias[0]

	return {
		financiamento: p
			? {
					processoId: p.processo_id,
					correspondente: p.correspondente,
					correspondenteWhatsapp: p.correspondente_whatsapp,
					etapa: p.etapa,
					parcelaEstimada: p.parcela_estimada,
					entrada: p.entrada,
					atualizadoEm: data(p.atualizado_em) as Date,
					simulacao: p.simulacao_id
						? {
								id: p.simulacao_id,
								registradaEm: data(p.registrada_em) as Date,
								dataSimulacao: p.data_simulacao,
								temPdf: p.tem_pdf === true,
							}
						: null,
					inconformidade: inconformidade
						? {
								retornoId: inconformidade.id,
								texto: inconformidade.descricao,
								criadaEm: data(inconformidade.recebido_em) as Date,
							}
						: null,
					credito: await creditoDoProcesso(p.processo_id),
					assinatura: await assinaturaDoProcesso(p.processo_id),
				}
			: null,
		pendencia: d
			? {
					documentoId: d.id,
					criadaPor: d.devolvido_por,
					criadaEm: data(d.updated_at) as Date,
					texto: `${d.documento}: ${d.motivo_devolucao ?? 'devolvido pelo correspondente.'}`,
				}
			: null,
	}
}

/**
 * O que falta para a "documentação anexada" da negociação, com a regra da sinalização: a primeira
 * leva conforme a renda do cliente (`exigencias` e `oQueFalta`, em `documento/objects`). Conta o que
 * chegou e ninguém recusou, da própria negociação ou do onboarding do cliente — um tipo por item,
 * ainda que faltem dois (os contracheques).
 *
 * Sem renda, `RENDA` vem primeiro: a sinalização recusaria com `RENDA_NAO_DECLARADA`, e o que
 * resolve é o "Declarar renda" da B09, para onde o passo do B08 leva.
 *
 * Na assinatura (o processo em `AGUARDANDO_ASSINATURA`), também a segunda leva, e `ESTADO_CIVIL` antes dela
 * quando não foi declarado: é o que o envio ao banco cobra do corretor (`conferirLevas`), e o próximo passo
 * dizia "Com o correspondente" (review da task 105). Antes da assinatura, a segunda leva não trava nada.
 */
export async function documentacaoQueFalta(negociacaoId: string): Promise<string[]> {
	const { rows: clientes } = await db.execute<{
		renda: TipoRenda | null
		estado_civil: EstadoCivil | null
		processo_etapa: string | null
	}>(sql`
		select c.renda_tipo::text as renda, c.estado_civil::text as estado_civil,
			(select p.etapa::text from processo_caixa p
				where p.negociacao_id = n.id and p.encerrado_em is null limit 1) as processo_etapa
		from negociacao n join cliente c on c.id = n.cliente_id
		where n.id = ${negociacaoId}
	`)
	const renda = clientes[0]?.renda ?? null
	const estadoCivil = clientes[0]?.estado_civil ?? null
	const naAssinatura = clientes[0]?.processo_etapa === 'AGUARDANDO_ASSINATURA'
	const { rows } = await db.execute<{ tipo: string; chegados: number }>(sql`
		select d.tipo::text as tipo, count(*)::int as chegados
		from documento d join negociacao n on n.cliente_id = d.cliente_id
		where n.id = ${negociacaoId}
			and d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO')
			and (d.negociacao_id is null or d.negociacao_id = n.id)
		group by d.tipo
	`)
	const chegados = new Map(rows.map(r => [r.tipo, r.chegados]))
	const perfil = { renda, estadoCivil }
	const documentos = [
		...exigencias('PRIMEIRA', perfil),
		...(naAssinatura ? exigencias('SEGUNDA', perfil) : []),
	]
		.filter(e => (chegados.get(e.tipo) ?? 0) < e.quantidade)
		.map(e => e.tipo as string)
	return [
		...(renda === null ? ['RENDA'] : []),
		...(naAssinatura && estadoCivil === null ? ['ESTADO_CIVIL'] : []),
		...documentos,
	]
}
