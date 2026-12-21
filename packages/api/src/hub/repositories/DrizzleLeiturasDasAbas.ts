import type { EstadoCivil, TipoRenda } from '@cliente/enums'
import { SITUACOES_VIVAS, type SituacaoDocumento, type TipoDocumento } from '@documento/enums'
import { checklistDoCliente, documentosNaLista, personalizadosComArquivo } from '@documento/objects'
import { alvoDescrito } from '@shared/db/alvoNoSql'
import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
import { type SQL, sql } from 'drizzle-orm'
import { devolucoesEmAbertoDe } from './DrizzleLeiturasDoCorretor'
import type {
	ContagemDaNegociacaoLida,
	EstadoDoInteresse,
	HistoricoLido,
	InteresseDoClienteLido,
	RecorteDaAba,
	VisitaLida,
} from './LeiturasDoHub'

/**
 * As abas de leitura do cliente (D05, B16) e da negociação (B08): interesses, visitas e histórico.
 * O recorte do corretor é o mesmo das telas vizinhas — `cliente.corretor_id` para o cliente (como o
 * detalhe) e `negociacao.corretor_id` para a negociação (como a B08). Fora dele é null, igual a não
 * existir.
 */

/** Quantos eventos a aba Histórico mostra; o total vem à parte, para a contagem da aba. */
const EVENTOS_DO_HISTORICO = 100

/**
 * O que o corretor não vê no histórico do cliente: os pedidos do titular (LGPD) são do Gerente, e os
 * eventos deles carregam o e-mail de resposta. O detalhe desconta o mesmo na contagem da aba.
 */
export const historicoVisivelAoCorretor = (alias: string) =>
	sql`and ${sql.raw(alias)}.entidade <> 'pedido_titular'`

const data = (valor: Date | string) => new Date(valor)

/** As etapas de negociação encerrada, como na `findAtivaDoCliente` que a B09 usa. */
const ENCERRADAS = sql.raw(ETAPAS_ENCERRADAS.map(etapa => `'${etapa}'`).join(', '))

async function existe(consulta: SQL): Promise<boolean> {
	return (await db.execute(consulta)).rows.length > 0
}

/** O cliente ou a negociação existe e, com `corretorId`, é dele. */
function visivel(recorte: RecorteDaAba, corretorId?: string): Promise<boolean> {
	const doCorretor = corretorId ? sql`and corretor_id = ${corretorId}` : sql``
	return 'clienteId' in recorte
		? existe(sql`select 1 from cliente where id = ${recorte.clienteId} ${doCorretor}`)
		: existe(sql`select 1 from negociacao where id = ${recorte.negociacaoId} ${doCorretor}`)
}

export async function interessesDoCliente(
	clienteId: string,
	corretorId?: string,
): Promise<InteresseDoClienteLido[] | null> {
	if (!(await visivel({ clienteId }, corretorId))) return null
	const { rows } = await db.execute<{
		id: string
		unidade: string
		unidade_id: string | null
		preferencia_andar: string | null
		metragem: string | null
		valor: string | null
		estado: EstadoDoInteresse
		created_at: string | Date
		updated_at: string | Date
		corretor: string | null
	}>(sql`
		select i.id, ${alvoDescrito('e', 'u', 'i')} as unidade, u.id as unidade_id, i.preferencia_andar,
			-- sem unidade (task 93), o valor do empreendimento e nenhuma metragem
			u.metragem, coalesce(u.valor, e.valor) as valor, i.estado, i.created_at, i.updated_at, cor.nome as corretor
		from interesse i
			left join unidade u on u.id = i.unidade_id
			join empreendimento e on e.id = i.empreendimento_id
			left join usuario cor on cor.id = i.corretor_id
		where i.cliente_id = ${clienteId}
		order by i.created_at desc
	`)
	return rows.map(linha => ({
		id: linha.id,
		unidade: linha.unidade,
		unidadeId: linha.unidade_id,
		preferenciaAndar: linha.preferencia_andar,
		metragem: linha.metragem,
		valor: linha.valor,
		estado: linha.estado,
		desdeEm: data(linha.created_at),
		atualizadoEm: data(linha.updated_at),
		corretor: linha.corretor,
	}))
}

/**
 * Quantos documentos a aba Documentos (a B09, `ListarDocumentosDoCliente`) mostra deste cliente a
 * quem lê: `documentosNaLista` sobre `checklistDoCliente`, a mesma regra que monta a lista — as vagas
 * da renda do cliente ocupadas (vivos e devoluções sem reenvio) e os documentos de fora das vagas. O
 * corretor (`veTudo` falso) não vê o de negociação anterior que a vaga atual já pede.
 *
 * Task 54: a conta era outra — todo vivo mais toda devolução aberta —, e divergia da lista quando a
 * devolução não cabia em vaga (o contracheque do onboarding devolvido com as duas vagas cheias) e
 * quando o corretor não via o documento da negociação anterior.
 */
export async function documentosNaAba(clienteId: string, veTudo: boolean): Promise<number> {
	const [cliente] = (
		await db.execute<{
			renda: TipoRenda | null
			estado_civil: EstadoCivil | null
			negociacao_ativa_id: string | null
		}>(sql`
			select c.renda_tipo::text as renda, c.estado_civil::text as estado_civil,
				(select n.id from negociacao n
					where n.cliente_id = c.id and n.etapa not in (${ENCERRADAS}) limit 1) as negociacao_ativa_id
			from cliente c where c.id = ${clienteId}
		`)
	).rows
	if (!cliente) return 0
	// a ordem de `DocumentoRepository.findDoCliente`: os mais recentes ocupam as vagas
	const { rows } = await db.execute<{
		id: string
		tipo: TipoDocumento
		negociacao_id: string | null
		situacao: SituacaoDocumento
		personalizado_id: string | null
	}>(sql`
		select id, tipo::text as tipo, negociacao_id, situacao::text as situacao, personalizado_id from documento
		where cliente_id = ${clienteId}
		order by created_at desc, id desc
	`)
	/** O personalizado (task 89) soma as vagas com arquivo, como a B09 as mostra (`arquivoDaVaga`). */
	const personalizados = personalizadosComArquivo(
		rows.map(d => ({
			personalizadoId: d.personalizado_id,
			situacao: d.situacao,
			estaVivo: SITUACOES_VIVAS.has(d.situacao),
		})),
	)
	return (
		personalizados +
		documentosNaLista(
			checklistDoCliente({
				renda: cliente.renda,
				estadoCivil: cliente.estado_civil,
				documentos: rows.map(d => ({
					id: { value: d.id },
					tipo: d.tipo,
					negociacaoId: d.negociacao_id ? { value: d.negociacao_id } : null,
					estaVivo: SITUACOES_VIVAS.has(d.situacao),
				})),
				negociacaoAtivaId: cliente.negociacao_ativa_id,
				abertas: new Set(await devolucoesEmAbertoDe(sql`select ${clienteId}::uuid`)),
				veTudo,
			}),
		)
	)
}

/** As visitas do recorte (alias `v`): o mesmo filtro da lista e da contagem da aba Visitas. */
function ondeDasVisitas(recorte: RecorteDaAba): SQL {
	return 'clienteId' in recorte
		? sql`v.cliente_id = ${recorte.clienteId}`
		: sql`v.interesse_id = (select interesse_id from negociacao where id = ${recorte.negociacaoId})`
}

/**
 * Os números das abas da B08 que o pen conta (P8i5D: "Documentos  7", "Visitas  2"; o Histórico vai
 * sem número), cada um com o filtro da lista da aba: os documentos do cliente como o corretor os vê
 * (a aba Documentos é a B09 embutida, e a B08 é do corretor) e as visitas do interesse de origem.
 */
export async function contagemDaNegociacao(negociacaoId: string): Promise<ContagemDaNegociacaoLida> {
	const [contagem] = (
		await db.execute<{ cliente_id: string; visitas: number }>(sql`
			select n.cliente_id,
				(select count(*) from visita v where ${ondeDasVisitas({ negociacaoId })})::int as visitas
			from negociacao n where n.id = ${negociacaoId}
		`)
	).rows
	return {
		documentos: contagem ? await documentosNaAba(contagem.cliente_id, false) : 0,
		visitas: contagem?.visitas ?? 0,
	}
}

/**
 * As visitas do recorte. Na negociação, as do interesse que a originou (`negociacao.interesse_id`
 * é obrigatório): as de outra unidade que o cliente visitou são do cliente, não desta negociação.
 */
export async function visitas(recorte: RecorteDaAba, corretorId?: string): Promise<VisitaLida[] | null> {
	if (!(await visivel(recorte, corretorId))) return null
	const onde = ondeDasVisitas(recorte)
	const { rows } = await db.execute<{
		id: string
		unidade: string
		inicio_em: string | Date
		fim_em: string | Date
		local: string
		estado: VisitaLida['estado']
		motivo: string | null
		remarcacoes: number
		corretor: string | null
	}>(sql`
		select v.id, ${alvoDescrito('e', 'u', 'vi')} as unidade, v.inicio_em, v.fim_em,
			v.local, v.estado, v.motivo_encerramento as motivo, cor.nome as corretor,
			(select count(*) from visita_historico h where h.visita_id = v.id)::int as remarcacoes
		from visita v
			join interesse vi on vi.id = v.interesse_id
			left join unidade u on u.id = v.unidade_id
			join empreendimento e on e.id = v.empreendimento_id
			left join usuario cor on cor.id = v.corretor_id
		where ${onde}
		order by v.inicio_em desc
	`)
	return rows.map(linha => ({
		id: linha.id,
		unidade: linha.unidade,
		inicioEm: data(linha.inicio_em),
		fimEm: data(linha.fim_em),
		local: linha.local,
		estado: linha.estado,
		motivo: linha.motivo,
		remarcacoes: linha.remarcacoes,
		corretor: linha.corretor,
	}))
}

/**
 * Os eventos da auditoria do recorte. No cliente, todo evento com o `cliente_id` dele — o mesmo
 * número da contagem do detalhe. Na negociação, os que apontam para ela ou para o que nasceu dela:
 * o interesse de origem e as visitas dele, os processos e suas simulações, as solicitações, os
 * documentos anexados sob ela e o financeiro (task 68). O cadastro do cliente e os outros
 * interesses ficam de fora.
 */
export async function historico(recorte: RecorteDaAba, corretorId?: string): Promise<HistoricoLido | null> {
	if (!(await visivel(recorte, corretorId))) return null
	const onde =
		'clienteId' in recorte
			? sql`e.cliente_id = ${recorte.clienteId} ${corretorId ? historicoVisivelAoCorretor('e') : sql``}`
			: sql`e.cliente_id = (select cliente_id from negociacao where id = ${recorte.negociacaoId})
				and e.entidade_id in (
					select id from negociacao where id = ${recorte.negociacaoId}
					union all select interesse_id from negociacao where id = ${recorte.negociacaoId}
					union all select v.id from visita v
						join negociacao n on n.interesse_id = v.interesse_id where n.id = ${recorte.negociacaoId}
					union all select id from processo_caixa where negociacao_id = ${recorte.negociacaoId}
					union all select s.id from simulacao s
						join processo_caixa p on p.id = s.processo_id where p.negociacao_id = ${recorte.negociacaoId}
					union all select id from solicitacao where negociacao_id = ${recorte.negociacaoId}
					union all select id from documento where negociacao_id = ${recorte.negociacaoId}
					union all select id from financeiro where negociacao_id = ${recorte.negociacaoId}
				)`
	return eventosDoHistorico(onde)
}

/**
 * O histórico do processo na C02 (task 19): os eventos do processo, das simulações e dos retornos dele e dos
 * documentos da negociação dele. O mesmo princípio do recorte da negociação, mais apertado: o correspondente
 * trabalha o processo, e não o cliente — o cadastro, os interesses e visitas, as outras negociações, o
 * financeiro e os pedidos do titular ficam de fora, e da negociação só entra a anotação de etapa (task 67,
 * `anotar_etapa`): o correspondente a escreve na própria C02 e a espera na aba. Só o correspondente com a negociação atribuída lê
 * (`negociacao.correspondente_id`, como a C02): o que não é dele volta `null`, igual a não existir. Depois
 * de uma redistribuição o novo lê a trilha inteira, a do anterior também: é o mesmo processo.
 */
export async function historicoDoProcesso(
	processoId: string,
	/** Nulo para a gerente, que lê o processo de qualquer correspondente (e o sem correspondente). */
	correspondenteId: string | null,
): Promise<HistoricoLido | null> {
	const { rows } = await db.execute<{ cliente_id: string; negociacao_id: string }>(sql`
		select n.cliente_id, n.id as negociacao_id
		from processo_caixa p join negociacao n on n.id = p.negociacao_id
		where p.id = ${processoId}${correspondenteId === null ? sql`` : sql` and n.correspondente_id = ${correspondenteId}`}
	`)
	const processo = rows[0]
	if (!processo) return null
	return eventosDoHistorico(sql`e.cliente_id = ${processo.cliente_id}
		and (
			e.entidade_id in (
				select ${processoId}::uuid
				union all select id from simulacao where processo_id = ${processoId}
				union all select id from retorno_caixa where processo_id = ${processoId}
				union all select id from documento where negociacao_id = ${processo.negociacao_id}
			)
			or (e.entidade = 'negociacao' and e.entidade_id = ${processo.negociacao_id} and e.acao = 'anotar_etapa')
		)`)
}

/** A contagem e os eventos mais recentes (até 100) da auditoria que o recorte `onde` (alias `e`) escolhe. */
async function eventosDoHistorico(onde: SQL): Promise<HistoricoLido> {
	const [total] = (
		await db.execute<{ total: number }>(
			sql`select count(*)::int as total from evento_auditoria e where ${onde}`,
		)
	).rows
	const { rows } = await db.execute<{
		id: string
		em: string | Date
		acao: string
		entidade: string
		entidade_id: string
		autor_tipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
		autor: string | null
		papel: string | null
		dados: Record<string, unknown>
	}>(sql`
		select e.id, e.em, e.acao, e.entidade, e.entidade_id, e.autor_tipo, e.autor_nome as autor, e.autor_papel as papel, e.dados
		from evento_auditoria e
		where ${onde}
		order by e.em desc, e.id
		limit ${EVENTOS_DO_HISTORICO}
	`)
	return {
		total: total?.total ?? 0,
		eventos: rows.map(e => ({
			id: e.id,
			em: data(e.em),
			acao: e.acao,
			entidade: e.entidade,
			entidadeId: e.entidade_id,
			autorTipo: e.autor_tipo,
			autor: e.autor,
			papel: e.papel,
			dados: e.dados,
		})),
	}
}
