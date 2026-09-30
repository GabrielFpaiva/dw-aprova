import { db } from '@shared/db/drizzle'
import { lead } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { TriagensDelegadas } from './TriagensDelegadas'

@injectable()
export class DrizzleTriagensDelegadas extends TriagensDelegadas {
	/** Sem `updated_at`: devolver a triagem não é contato, e a espera da fila segue contando. */
	async devolverAoGerente(correspondenteId: string, tx?: Transaction): Promise<string[]> {
		const conn = tx ?? db
		const linhas = await conn
			.update(lead)
			.set({ triagemDelegadaA: null, triagemDelegadaEm: null })
			.where(eq(lead.triagemDelegadaA, correspondenteId))
			.returning({ id: lead.id })
		return linhas.map(l => l.id).sort()
	}
}
