import { eventoAuditoria } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, desc, eq, inArray, or, type SQL, sql } from 'drizzle-orm'
import type { AcaoAuditada } from './acoes'
import { ehTransacaoEmMemoria, eventosEmMemoria } from './memoria'

/**
 * Qual destas ações a trilha viu por último nesta entidade, ou null se nenhuma. Lê pela transação da
 * ação, então vê o que ela mesma já gravou, e vai pelo `evento_auditoria_entidade_idx` (task 32).
 *
 * Compara ordem de eventos, e não a hora de um evento com a de outra tabela: o `em` vem do relógio do
 * banco, e o de uma entidade costuma vir do da API.
 *
 * `voltasAte`: além das ações, o "Voltar para…" da gerente (`forcar_etapa` na volta) a uma destas etapas conta, e
 * aparece como `forcar_etapa` (revisão da #441: a volta à simulação deixava aceitar a simulação de antes). O avanço
 * forçado não conta: ele não desfaz nada.
 */
export async function ultimaAcaoEntre(
	acoes: readonly AcaoAuditada[],
	entidade: string,
	entidadeId: string,
	tx: Transaction,
	voltasAte: readonly string[] = [],
): Promise<AcaoAuditada | null> {
	const ehVolta = (acao: string, dados: unknown) => {
		const d = dados as { direcao?: string; para?: string } | null
		return acao === 'forcar_etapa' && d?.direcao === 'VOLTAR' && voltasAte.includes(d.para ?? '')
	}
	if (ehTransacaoEmMemoria(tx)) {
		const ultimo = eventosEmMemoria.findLast(
			e =>
				e.entidade === entidade &&
				e.entidadeId === entidadeId &&
				(acoes.includes(e.acao as AcaoAuditada) || (voltasAte.length > 0 && ehVolta(e.acao, e.dados))),
		)
		return (ultimo?.acao as AcaoAuditada | undefined) ?? null
	}
	const dasVoltas: SQL | undefined =
		voltasAte.length > 0
			? and(
					eq(eventoAuditoria.acao, 'forcar_etapa'),
					sql`${eventoAuditoria.dados} ->> 'direcao' = 'VOLTAR'`,
					inArray(sql`${eventoAuditoria.dados} ->> 'para'`, [...voltasAte]),
				)
			: undefined
	const [ultimo] = await tx
		.select({ acao: eventoAuditoria.acao })
		.from(eventoAuditoria)
		.where(
			and(
				eq(eventoAuditoria.entidade, entidade),
				eq(eventoAuditoria.entidadeId, entidadeId),
				dasVoltas
					? or(inArray(eventoAuditoria.acao, [...acoes]), dasVoltas)
					: inArray(eventoAuditoria.acao, [...acoes]),
			),
		)
		.orderBy(desc(eventoAuditoria.em), desc(eventoAuditoria.id))
		.limit(1)
	return (ultimo?.acao as AcaoAuditada | undefined) ?? null
}
