import type { Banco } from '@financiamento/enums'
import { mascararCpf, mesCivil } from '@hub/objects'
import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
import { semDdi } from '@shared/objects/Telefone'
import {
	type CanalPedido,
	type CanalResposta,
	type EnvioResposta,
	ESTADOS_FINAIS,
	EstadoPedido,
	GUARDA_DA_COPIA_DIAS,
	type MeioConfirmacao,
	type MotivoRecusa,
	TipoEventoPedido,
	TipoPedido,
} from '@titular/enums'
import { respostaDeCompartilhamento } from '@titular/objects'
import { sql } from 'drizzle-orm'
import type {
	AbaDePedidos,
	CopiaLida,
	DetalheDoPedidoLido,
	FilaDePedidosLida,
	FiltroDePedidos,
	PedidoNaFilaLido,
	SituacaoDoTitularLida,
	TitularLido,
} from './LeiturasDoHub'

/**
 * As consultas dos pedidos do titular (`A15`, `A16`), fora de `DrizzleLeiturasDoHub` como as do
 * corretor e do correspondente. Spec `2026-09-23-pedidos-do-titular-design.md`.
 *
 * A fila lê todos os pedidos e recorta aqui: pedido do titular é raro (alguns por mês), e os
 * indicadores e as contagens das abas são sempre do conjunto inteiro — uma consulta só serve os três.
 */

const DIA_MS = 24 * 60 * 60 * 1000
/** Fortaleza é -03:00 o ano inteiro (ver `Relogio.ts`). */
const FUSO_MS = 3 * 60 * 60 * 1000
const URGENTE_EM_DIAS = 3
const TITULARES_NA_BUSCA = 10

const diaCivil = (instante: Date) => Math.floor((instante.getTime() - FUSO_MS) / DIA_MS)

/** Dias civis entre hoje e o vencimento. Pausado ou encerrado não tem contagem. */
function diasRestantes(agora: Date, venceEm: Date, estado: EstadoPedido): number | null {
	if (estado === EstadoPedido.AGUARDANDO_TITULAR || ESTADOS_FINAIS.has(estado)) return null
	return diaCivil(venceEm) - diaCivil(agora)
}

const data = (valor: Date | string) => new Date(valor)
const dataOuNulo = (valor: Date | string | null) => (valor ? new Date(valor) : null)

/**
 * Lead é quem tem lead e nunca chegou a negociar. O titular que é o lead da página de captura (task 75), sem
 * cliente, é lead: a coluna `p.lead_id` diz.
 */
const EH_LEAD = sql`(exists (select 1 from lead l where l.cliente_id = c.id)
	and not exists (select 1 from negociacao n where n.cliente_id = c.id))`

/** Telefone na busca: 8 dígitos ou mais, contidos (o número inteiro, ou sem o DDD). Menos que isso é ruído. */
const DIGITOS_DO_TELEFONE = 8

const NA_ABA: Record<AbaDePedidos, (p: PedidoNaFilaLido) => boolean> = {
	TODOS: () => true,
	ABERTOS: p => !ESTADOS_FINAIS.has(p.estado),
	AGUARDANDO_TITULAR: p => p.estado === EstadoPedido.AGUARDANDO_TITULAR,
	RESPONDIDOS: p => p.estado === EstadoPedido.RESPONDIDO,
	RECUSADOS: p => p.estado === EstadoPedido.RECUSADO,
}

type LinhaDaFila = {
	id: string
	nome: string | null
	cpf: string | null
	telefone: string | null
	eh_lead: boolean
	tipo: TipoPedido
	canal: CanalPedido
	estado: EstadoPedido
	recebido_em: string
	vence_em: string
	pausado_em: string | null
	encerrado_em: string | null
	resposta_email: EnvioResposta | null
}

/**
 * A ordem da `A15` ("ordenados pelo prazo, o mais urgente primeiro"): abertos correndo, pelo
 * vencimento; depois os pausados, pelo mais antigo na pausa; depois os encerrados, o mais recente
 * primeiro.
 */
function ordem(a: LinhaDaFila, b: LinhaDaFila): number {
	const grupo = (l: LinhaDaFila) =>
		ESTADOS_FINAIS.has(l.estado) ? 2 : l.estado === EstadoPedido.AGUARDANDO_TITULAR ? 1 : 0
	const chave = (l: LinhaDaFila) => {
		const g = grupo(l)
		if (g === 0) return data(l.vence_em).getTime()
		if (g === 1) return data(l.pausado_em as string).getTime()
		return -data(l.encerrado_em as string).getTime()
	}
	return grupo(a) - grupo(b) || chave(a) - chave(b) || a.id.localeCompare(b.id)
}

export async function filaDePedidosDoTitular(
	agora: Date,
	filtro: FiltroDePedidos,
): Promise<FilaDePedidosLida> {
	const { rows } = await db.execute<LinhaDaFila>(sql`
		select p.id, coalesce(c.nome, l.nome) as nome, c.cpf, coalesce(c.telefone, l.telefone) as telefone,
			(p.lead_id is not null or ${EH_LEAD}) as eh_lead, p.tipo, p.canal, p.estado, p.recebido_em,
			p.vence_em, p.pausado_em, p.encerrado_em, p.resposta_email
		from pedido_titular p
			-- o titular é um cliente ou o lead da página de captura sem cliente (task 75)
			left join cliente c on c.id = p.cliente_id
			left join lead l on l.id = p.lead_id
	`)
	const linhas = [...rows].sort(ordem)

	const pedidos: (PedidoNaFilaLido & {
		cpfCru: string | null
		telefoneCru: string | null
		venceEm: Date
		encerradoEm: Date | null
	})[] = linhas.map(l => ({
		id: l.id,
		titular: l.nome,
		ehLead: l.eh_lead,
		tipo: l.tipo,
		canal: l.canal,
		recebidoEm: data(l.recebido_em),
		diasRestantes: diasRestantes(agora, data(l.vence_em), l.estado),
		pausado: l.estado === EstadoPedido.AGUARDANDO_TITULAR,
		estado: l.estado,
		respostaEmail: l.resposta_email,
		cpfCru: l.cpf,
		telefoneCru: l.telefone,
		venceEm: data(l.vence_em),
		encerradoEm: dataOuNulo(l.encerrado_em),
	}))

	const correndo = pedidos.filter(p => p.diasRestantes !== null)
	const urgentes = correndo.filter(p => (p.diasRestantes as number) <= URGENTE_EM_DIAS)
	const mes = mesCivil(agora)
	const encerradosNoMes = pedidos.filter(
		p => p.encerradoEm && p.encerradoEm >= mes.inicio && p.encerradoEm < mes.fim,
	)

	const busca = filtro.busca?.trim().toLowerCase() ?? ''
	const digitos = busca.replace(/\D/g, '')
	const visiveis = pedidos.filter(p => {
		if (!NA_ABA[filtro.aba ?? 'TODOS'](p)) return false
		if (filtro.tipo && p.tipo !== filtro.tipo) return false
		if (!busca) return true
		const peloNome = (p.titular ?? '').toLowerCase().includes(busca)
		const peloCpf = digitos.length === 11 && p.cpfCru === digitos
		const peloTelefone = digitos.length >= DIGITOS_DO_TELEFONE && (p.telefoneCru ?? '').includes(digitos)
		return peloNome || peloCpf || peloTelefone
	})

	return {
		indicadores: {
			abertos: pedidos.filter(NA_ABA.ABERTOS).length,
			aguardandoTitular: pedidos.filter(NA_ABA.AGUARDANDO_TITULAR).length,
			vencemEmAte3Dias: urgentes.length,
			proximoVencimento: correndo[0]?.venceEm ?? null,
			respondidosNoMes: encerradosNoMes.length,
			recusadosNoMes: encerradosNoMes.filter(NA_ABA.RECUSADOS).length,
		},
		abas: {
			TODOS: pedidos.length,
			ABERTOS: pedidos.filter(NA_ABA.ABERTOS).length,
			AGUARDANDO_TITULAR: pedidos.filter(NA_ABA.AGUARDANDO_TITULAR).length,
			RESPONDIDOS: pedidos.filter(NA_ABA.RESPONDIDOS).length,
			RECUSADOS: pedidos.filter(NA_ABA.RECUSADOS).length,
		},
		pedidos: visiveis.map(
			({ cpfCru: _, telefoneCru: __, venceEm: ___, encerradoEm: ____, ...pedido }) => pedido,
		),
	}
}

/**
 * A busca do diálogo "Registrar pedido": nome contém, ou o CPF inteiro. CPF sai mascarado.
 *
 * Com `comLeads` (task 75), entra também o lead da página de captura que ainda não tem cliente: pelo nome ou
 * pelo WhatsApp que deixou (8 dígitos ou mais, contidos), sem CPF. O lead que já tem cliente não entra como
 * lead — ele é o cliente, e o pedido é dele.
 */
export async function titularesParaPedido(busca: string, comLeads = false): Promise<TitularLido[]> {
	const termo = busca.trim()
	if (termo.length < 2) return []
	const digitos = termo.replace(/\D/g, '')
	const porCpf = digitos.length === 11 ? sql` or c.cpf = ${digitos}` : sql``
	const nome = `%${termo}%`
	const leads = comLeads
		? sql`
			union all
			select null::uuid as cliente_id, l.id as lead_id, l.nome, null as cpf, l.telefone, true as eh_lead
			from lead l
			where l.cliente_id is null and (l.nome ilike ${nome}${
				digitos.length >= DIGITOS_DO_TELEFONE ? sql` or l.telefone like ${`%${digitos}%`}` : sql``
			})`
		: sql``
	const { rows } = await db.execute<{
		cliente_id: string | null
		lead_id: string | null
		nome: string | null
		cpf: string | null
		telefone: string | null
		eh_lead: boolean
	}>(sql`
		select * from (
			select c.id as cliente_id, null::uuid as lead_id, c.nome, c.cpf, null as telefone, ${EH_LEAD} as eh_lead
			from cliente c
			where c.nome ilike ${nome}${porCpf}
			${leads}
		) t
		order by t.nome nulls last, coalesce(t.cliente_id, t.lead_id)
		limit ${TITULARES_NA_BUSCA}
	`)
	return rows.map(r => ({
		clienteId: r.cliente_id,
		leadId: r.lead_id,
		nome: r.nome,
		cpf: r.cpf ? mascararCpf(r.cpf) : null,
		telefone: r.telefone,
		ehLead: r.eh_lead,
	}))
}

const encerradas = sql.join(
	ETAPAS_ENCERRADAS.map(etapa => sql`${etapa}`),
	sql`, `,
)

/**
 * A negociação ativa do titular com o processo mais recente dela, o contrato assinado em qualquer
 * negociação, e as pessoas. Sem negociação ativa, o corretor é o da carteira. Sem correspondente na negociação,
 * o da pré-análise aberta (task 106.5, E-12; uma por cliente, então a junção não repete a linha).
 */
async function situacaoDoTitular(leitor: Leitor, clienteId: string): Promise<SituacaoDoTitularLida> {
	const { rows } = await leitor.execute<{
		negociacao_id: string | null
		etapa: string | null
		processo_id: string | null
		processo_etapa: string | null
		protocolo: string | null
		contrato_assinado: boolean
		corretor: string | null
		correspondente: string | null
	}>(sql`
		select n.id as negociacao_id, n.etapa, pc.id as processo_id, pc.etapa as processo_etapa, pc.protocolo,
			exists (
				select 1 from negociacao a
				where a.cliente_id = c.id and a.etapa in ('CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE')
			) as contrato_assinado,
			coalesce(uc.nome, ucc.nome) as corretor, coalesce(us.nome, upa.nome) as correspondente
		from cliente c
		left join negociacao n on n.cliente_id = c.id and n.etapa not in (${encerradas})
		left join lateral (
			select p.id, p.etapa, p.protocolo from processo_caixa p
			where p.negociacao_id = n.id order by p.criado_em desc limit 1
		) pc on true
		left join usuario uc on uc.id = n.corretor_id
		left join usuario ucc on ucc.id = c.corretor_id
		left join usuario us on us.id = n.correspondente_id
		left join pre_analise pa on pa.cliente_id = c.id and pa.encerrada_em is null
		left join usuario upa on upa.id = pa.correspondente_id
		where c.id = ${clienteId}
		limit 1
	`)
	const r = rows[0]
	return {
		negociacao: r?.negociacao_id ? { id: r.negociacao_id, etapa: r.etapa as string } : null,
		processo: r?.processo_id
			? { id: r.processo_id, etapa: r.processo_etapa as string, protocolo: r.protocolo }
			: null,
		contratoAssinado: r?.contrato_assinado ?? false,
		corretor: r?.corretor ?? null,
		correspondente: r?.correspondente ?? null,
	}
}

/**
 * O estado da cópia a partir do último `COPIA_GERADA` e da coluna de expiração. Sem a coluna (a
 * rotina já apagou), a cópia existiu e está expirada; o prazo mostrado é o da guarda que ela teve.
 */
function copiaDoPedido(
	agora: Date,
	eventos: { tipo: TipoEventoPedido; em: string; dados: Record<string, unknown> }[],
	expiraEmDaColuna: Date | null,
): CopiaLida | null {
	const gerada = eventos.findLast(e => e.tipo === TipoEventoPedido.COPIA_GERADA)
	if (!gerada) return null
	const geradaEm = data(gerada.em)
	const expiraEm = expiraEmDaColuna ?? new Date(geradaEm.getTime() + GUARDA_DA_COPIA_DIAS * DIA_MS)
	return {
		geradaEm,
		expiraEm,
		expirada: expiraEmDaColuna === null || expiraEm.getTime() <= agora.getTime(),
		secoes: Number(gerada.dados.secoes ?? 0),
		arquivos: Number(gerada.dados.arquivos ?? 0),
		bytes: Number(gerada.dados.bytes ?? 0),
	}
}

type Leitor = Pick<typeof db, 'execute'>

/**
 * Os bancos que já receberam documentos do titular (task 33): o de cada processo enviado, de qualquer
 * negociação, viva ou encerrada — os dados já foram compartilhados, e a LGPD pergunta o que aconteceu. Na
 * ordem do primeiro envio, sem repetir.
 *
 * Também os bancos dos envios registrados na trilha: a volta de etapa da gerente apaga o banco do processo, e o
 * avanço seguinte grava a Caixa por cima (terceira revisão da #441). O envio que já saiu não se desfaz.
 */
async function bancosDoTitular(leitor: Leitor, clienteId: string): Promise<Banco[]> {
	const { rows } = await leitor.execute<{ banco: Banco }>(sql`
		select banco from (
			select p.banco, p.enviado_em as em from processo_caixa p join negociacao n on n.id = p.negociacao_id
			where n.cliente_id = ${clienteId} and p.enviado_em is not null and p.banco is not null
			union all
			select dados ->> 'banco', em from evento_auditoria
			where cliente_id = ${clienteId} and acao = 'registrar_envio_a_caixa' and dados ->> 'banco' is not null
		) envios
		group by banco
		order by min(em), banco
	`)
	return rows.map(r => r.banco)
}

/**
 * O pedido, o histórico e a situação numa transação só de leitura, em `repeatable read`: lidos em
 * consultas soltas, uma geração da cópia entre elas mostraria a cópia nova com o prazo da antiga — e
 * ela apareceria expirada (review do Codex no #67).
 */
export function detalheDoPedidoDoTitular(agora: Date, id: string): Promise<DetalheDoPedidoLido | null> {
	return db.transaction(tx => lerDetalhe(tx, agora, id), {
		isolationLevel: 'repeatable read',
		accessMode: 'read only',
	})
}

/** As `ligadas` são as que o `ConversaRepository.apagarDoTitular` apaga: a mesma régua, o lead do titular. */
async function conversasDaDuda(
	leitor: Leitor,
	titular: { cliente_id: string | null; lead_id: string | null; telefone: string | null },
): Promise<{ ligadas: number; soltas: number }> {
	const doTitular = titular.cliente_id
		? sql`l.cliente_id = ${titular.cliente_id}`
		: sql`l.id = ${titular.lead_id}`
	const { rows } = await leitor.execute<{ ligadas: number; soltas: number }>(sql`
		select count(*) filter (where ${doTitular})::int as ligadas,
			count(*) filter (
				where (${doTitular}) is not true and l.cliente_id is null and v.telefone = ${semDdi(titular.telefone ?? '')}
			)::int as soltas
		from conversa v left join lead l on l.id = v.lead_id
	`)
	return rows[0] ?? { ligadas: 0, soltas: 0 }
}

async function lerDetalhe(leitor: Leitor, agora: Date, id: string): Promise<DetalheDoPedidoLido | null> {
	const { rows } = await leitor.execute<{
		id: string
		tipo: TipoPedido
		canal: CanalPedido
		estado: EstadoPedido
		descricao: string
		recebido_em: string
		vence_em: string
		meio_confirmacao: MeioConfirmacao | null
		motivo_recusa: MotivoRecusa | null
		resposta_email: EnvioResposta | null
		resposta_canal: CanalResposta | null
		registrado_por: string | null
		encerrado_em: string | null
		cliente_id: string | null
		lead_id: string | null
		nome: string | null
		cpf: string | null
		email: string | null
		telefone: string | null
		endereco: string | null
		eh_lead: boolean
		apagado: boolean
		negociacao_ativa: boolean
		responsavel: string | null
		copia_expira_em: string | null
	}>(sql`
		select p.id, p.tipo, p.canal, p.estado, p.descricao, p.recebido_em, p.vence_em, p.meio_confirmacao,
			p.motivo_recusa, p.resposta_email, p.resposta_canal, u.nome as registrado_por, p.encerrado_em,
			p.cliente_id, p.lead_id, coalesce(c.nome, l.nome) as nome, c.cpf, c.email,
			coalesce(c.telefone, l.telefone) as telefone, c.endereco, (p.lead_id is not null or ${EH_LEAD}) as eh_lead,
			p.titular_apagado_em is not null as apagado,
			exists (
				select 1 from negociacao n
				where n.cliente_id = c.id
					and n.etapa not in (${encerradas})
			) as negociacao_ativa,
			ur.nome as responsavel,
			p.copia_expira_em
		from pedido_titular p
		-- o titular é um cliente ou o lead da página de captura sem cliente (task 75)
		left join cliente c on c.id = p.cliente_id
		left join lead l on l.id = p.lead_id
		left join usuario ur on ur.id = l.responsavel_id
		left join usuario u on u.id = p.registrado_por
		where p.id = ${id}
	`)
	const p = rows[0]
	if (!p) return null

	const { rows: eventos } = await leitor.execute<{
		id: string
		tipo: TipoEventoPedido
		em: string
		autor: string | null
		texto: string | null
		dados: Record<string, unknown>
	}>(sql`
		select e.id, e.tipo, e.em, u.nome as autor, e.texto, e.dados
		from evento_pedido_titular e left join usuario u on u.id = e.autor_id
		where e.pedido_id = ${id}
		order by e.em, e.ordem
	`)

	return {
		pedido: {
			id: p.id,
			tipo: p.tipo,
			canal: p.canal,
			estado: p.estado,
			descricao: p.descricao,
			recebidoEm: data(p.recebido_em),
			venceEm: data(p.vence_em),
			diasRestantes: diasRestantes(agora, data(p.vence_em), p.estado),
			meioConfirmacao: p.meio_confirmacao,
			motivoRecusa: p.motivo_recusa,
			respostaEmail: p.resposta_email,
			respostaCanal: p.resposta_canal,
			registradoPor: p.registrado_por,
			encerradoEm: dataOuNulo(p.encerrado_em),
		},
		titular: {
			clienteId: p.cliente_id,
			leadId: p.lead_id,
			nome: p.nome,
			cpf: p.cpf ? mascararCpf(p.cpf) : null,
			email: p.email,
			telefone: p.telefone,
			endereco: p.endereco,
			ehLead: p.eh_lead,
			apagado: p.apagado,
			negociacaoAtiva: p.negociacao_ativa,
			/**
			 * O lead da captura não negocia nem tem processo: a situação dele é o responsável (task 63), se o
			 * Gerente já o mandou a um corretor.
			 */
			situacao: p.cliente_id
				? await situacaoDoTitular(leitor, p.cliente_id)
				: {
						negociacao: null,
						processo: null,
						contratoAssinado: false,
						corretor: p.responsavel,
						correspondente: null,
					},
		},
		// task 33: com os bancos dos processos enviados; sem nenhum, o marcador, e a trava do envio vale
		respostaSugerida:
			p.tipo === TipoPedido.COMPARTILHAMENTO
				? respostaDeCompartilhamento(p.cliente_id ? await bancosDoTitular(leitor, p.cliente_id) : [])
				: null,
		conversasDaDuda:
			p.tipo === TipoPedido.ELIMINACAO || p.tipo === TipoPedido.COPIA
				? await conversasDaDuda(leitor, p)
				: null,
		copia: copiaDoPedido(agora, eventos, dataOuNulo(p.copia_expira_em)),
		historico: eventos.map(e => ({
			id: e.id,
			tipo: e.tipo,
			em: data(e.em),
			autor: e.autor,
			texto: e.texto,
			dados: e.dados,
		})),
	}
}
