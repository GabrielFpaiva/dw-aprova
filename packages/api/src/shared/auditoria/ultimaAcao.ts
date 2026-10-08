import { eventoAuditoria } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, desc, eq, inArray } from 'drizzle-orm'
import type { AcaoAuditada } from './acoes'
import { ehTransacaoEmMemoria, eventosEmMemoria } from './memoria'

/**
 * Qual destas ações a trilha viu por último nesta entidade, ou null se nenhuma. Lê pela transação da
 * ação, então vê o que ela mesma já gravou, e vai pelo `evento_auditoria_entidade_idx` (task 32).
 *
 * Compara ordem de eventos, e não a hora de um evento com a de outra tabela: o `em` vem do relógio do
 * banco, e o de uma entidade costuma vir do da API.
 */
export async function ultimaAcaoEntre(
	acoes: readonly AcaoAuditada[],
	entidade: string,
	entidadeId: string,
	tx: Transaction,
): Promise<AcaoAuditada | null> {
	if (ehTransacaoEmMemoria(tx)) {
		const ultimo = eventosEmMemoria.findLast(
			e => e.entidade === entidade && e.entidadeId === entidadeId && acoes.includes(e.acao as AcaoAuditada),
		)
		return (ultimo?.acao as AcaoAuditada | undefined) ?? null
	}
	const [ultimo] = await tx
		.select({ acao: eventoAuditoria.acao })
		.from(eventoAuditoria)
		.where(
			and(
				eq(eventoAuditoria.entidade, entidade),
				eq(eventoAuditoria.entidadeId, entidadeId),
				inArray(eventoAuditoria.acao, [...acoes]),
			),
		)
		.orderBy(desc(eventoAuditoria.em), desc(eventoAuditoria.id))
		.limit(1)
	return (ultimo?.acao as AcaoAuditada | undefined) ?? null
}
