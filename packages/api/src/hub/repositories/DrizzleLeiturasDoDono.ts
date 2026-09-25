import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'
import type { FilaDePedidosLida, VisaoGeralDoDonoLida } from './LeiturasDoHub'

/** Onde a A15 conta "vence em até 3 dias": a visão geral mostra os mesmos pedidos. */
const URGENTE_EM_DIAS = 3

/**
 * As consultas da visão geral do Dono (fase 2D), fora de `DrizzleLeiturasDoHub` como as do corretor,
 * do correspondente e do titular. Os pedidos do titular vêm da mesma fila da A15, recortada aqui,
 * para os dois lugares nunca discordarem sobre o que está vencendo.
 */
export async function visaoGeralDoDono(
	filaDePedidos: () => Promise<FilaDePedidosLida>,
): Promise<VisaoGeralDoDonoLida> {
	const [equipe] = (
		await db.execute<VisaoGeralDoDonoLida['equipe']>(sql`
			select
				(select count(*) from usuario where ativo and papel = 'CORRETOR')::int as "corretoresAtivos",
				(select count(*) from usuario where ativo and papel = 'CORRESPONDENTE')::int as "correspondentesAtivos",
				-- A mesma régua da Equipe (A11), que mostra o convite vencido para o Dono reenviar (review da #83).
				(select count(*) from convite where aceito_em is null)::int as "convitesPendentes"
		`)
	).rows

	const liberacoes = (
		await db.execute<VisaoGeralDoDonoLida['liberacoes'][number]>(sql`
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
		await db.execute<VisaoGeralDoDonoLida['desistencias'][number]>(sql`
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
