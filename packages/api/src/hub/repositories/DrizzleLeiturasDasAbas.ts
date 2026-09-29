import { db } from '@shared/db/drizzle'
import { SITUACOES_VIVAS_NO_INDICE } from '@shared/db/drizzle/schema'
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
 * O que o corretor não vê no histórico do cliente: os pedidos do titular (LGPD) são do Dono, e os
 * eventos deles carregam o e-mail de resposta. O detalhe desconta o mesmo na contagem da aba.
 */
export const historicoVisivelAoCorretor = (alias: string) =>
	sql`and ${sql.raw(alias)}.entidade <> 'pedido_titular'`

const data = (valor: Date | string) => new Date(valor)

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
		unidade_id: string
		metragem: string
		valor: string
		estado: EstadoDoInteresse
		created_at: string | Date
		updated_at: string | Date
		corretor: string | null
	}>(sql`
		select i.id, e.nome || ' · ' || u.bloco || ' · ' || u.numero as unidade, u.id as unidade_id,
			u.metragem, u.valor, i.estado, i.created_at, i.updated_at, cor.nome as corretor
		from interesse i
			join unidade u on u.id = i.unidade_id
			join empreendimento e on e.id = u.empreendimento_id
			left join usuario cor on cor.id = i.corretor_id
		where i.cliente_id = ${clienteId}
		order by i.created_at desc
	`)
	return rows.map(linha => ({
		id: linha.id,
		unidade: linha.unidade,
		unidadeId: linha.unidade_id,
		metragem: linha.metragem,
		valor: linha.valor,
		estado: linha.estado,
		desdeEm: data(linha.created_at),
		atualizadoEm: data(linha.updated_at),
		corretor: linha.corretor,
	}))
}

/**
 * Quantos documentos a aba Documentos (a B09, `ListarDocumentosDoCliente`) mostra dos clientes que
 * `clientes` (uma subconsulta de ids) seleciona: os vivos (`SITUACOES_VIVAS`, pela lista do índice
 * único parcial) e as devoluções ainda sem reenvio, que o checklist põe na vaga como "Corrigir". A
 * devolução já reenviada não conta (o reenvio é outra linha, e vivo), nem o upload abandonado.
 */
export async function documentosNaAba(clientes: SQL): Promise<number> {
	const [vivos] = (
		await db.execute<{ total: number }>(sql`
			select count(*)::int as total from documento
			where cliente_id in (${clientes})
				and situacao in (${sql.join(
					SITUACOES_VIVAS_NO_INDICE.map(situacao => sql`${situacao}`),
					sql`, `,
				)})
		`)
	).rows
	return (vivos?.total ?? 0) + (await devolucoesEmAbertoDe(clientes)).length
}

/** As visitas do recorte (alias `v`): o mesmo filtro da lista e da contagem da aba Visitas. */
function ondeDasVisitas(recorte: RecorteDaAba): SQL {
	return 'clienteId' in recorte
		? sql`v.cliente_id = ${recorte.clienteId}`
		: sql`v.interesse_id = (select interesse_id from negociacao where id = ${recorte.negociacaoId})`
}

/**
 * Os números das abas da B08 que o pen conta (P8i5D: "Documentos  7", "Visitas  2"; o Histórico vai
 * sem número), cada um com o filtro da lista da aba: os documentos do cliente (a aba Documentos é a
 * B09 embutida) e as visitas do interesse de origem.
 */
export async function contagemDaNegociacao(negociacaoId: string): Promise<ContagemDaNegociacaoLida> {
	const [visitas] = (
		await db.execute<{ total: number }>(sql`
			select count(*)::int as total from visita v where ${ondeDasVisitas({ negociacaoId })}
		`)
	).rows
	return {
		documentos: await documentosNaAba(sql`select cliente_id from negociacao where id = ${negociacaoId}`),
		visitas: visitas?.total ?? 0,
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
		select v.id, e.nome || ' · ' || u.bloco || ' · ' || u.numero as unidade, v.inicio_em, v.fim_em,
			v.local, v.estado, v.motivo_encerramento as motivo, cor.nome as corretor,
			(select count(*) from visita_historico h where h.visita_id = v.id)::int as remarcacoes
		from visita v
			join unidade u on u.id = v.unidade_id
			join empreendimento e on e.id = u.empreendimento_id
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
 * o interesse de origem e as visitas dele, os processos e suas simulações, as solicitações e os
 * documentos anexados sob ela. O cadastro do cliente e os outros interesses ficam de fora.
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
				)`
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
