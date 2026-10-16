import { SessaoDoApp } from '@identificacao/entities'
import { db } from '@shared/db/drizzle'
import { sessaoDoApp } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, isNull, lt } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { SessaoRepository } from './SessaoRepository'

@injectable()
export class DrizzleSessaoRepository extends SessaoRepository {
	async save(sessao: SessaoDoApp, tx?: Transaction): Promise<void> {
		const p = sessao.props()
		await (tx ?? db)
			.insert(sessaoDoApp)
			.values(p)
			.onConflictDoUpdate({
				target: sessaoDoApp.id,
				set: { revogadaEm: p.revogadaEm, substituidaPor: p.substituidaPor },
			})
	}

	async findByRefreshHashForUpdate(hash: string, tx: Transaction): Promise<SessaoDoApp | null> {
		const [row] = await tx.select().from(sessaoDoApp).where(eq(sessaoDoApp.refreshHash, hash)).for('update')
		return row ? SessaoDoApp.restore(row) : null
	}

	async findByIdForUpdate(id: string, tx: Transaction): Promise<SessaoDoApp | null> {
		const [row] = await tx.select().from(sessaoDoApp).where(eq(sessaoDoApp.id, id)).for('update')
		return row ? SessaoDoApp.restore(row) : null
	}

	async apagarVencidasDoCliente(clienteId: string, agora: Date, tx?: Transaction): Promise<number> {
		const linhas = await (tx ?? db)
			.delete(sessaoDoApp)
			.where(and(eq(sessaoDoApp.clienteId, clienteId), lt(sessaoDoApp.expiraEm, agora)))
			.returning({ id: sessaoDoApp.id })
		return linhas.length
	}

	async revogarDoCliente(clienteId: string, agora: Date, tx?: Transaction): Promise<number> {
		const linhas = await (tx ?? db)
			.update(sessaoDoApp)
			.set({ revogadaEm: agora })
			.where(and(eq(sessaoDoApp.clienteId, clienteId), isNull(sessaoDoApp.revogadaEm)))
			.returning({ id: sessaoDoApp.id })
		return linhas.length
	}
}
