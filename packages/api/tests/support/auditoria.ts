import { db } from '@shared/db/drizzle'
import { eventoAuditoria } from '@shared/db/drizzle/schema'
import { asc, eq } from 'drizzle-orm'

/**
 * Os eventos de auditoria de uma ação, na ordem em que foram gravados. Os testes de usecase
 * usam para afirmar que a ação deixou rastro — é o item 3 da spec de auditoria.
 */
export function eventosDe(acao: string) {
	return db
		.select()
		.from(eventoAuditoria)
		.where(eq(eventoAuditoria.acao, acao))
		.orderBy(asc(eventoAuditoria.em))
}
