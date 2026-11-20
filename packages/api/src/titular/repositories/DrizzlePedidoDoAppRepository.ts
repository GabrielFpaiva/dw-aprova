import { db } from '@shared/db/drizzle'
import { pedidoEliminacaoDoApp } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { asc, desc, eq, isNull } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type PedidoDoApp, PedidoDoAppRepository } from './PedidoDoAppRepository'

const toPedido = (r: typeof pedidoEliminacaoDoApp.$inferSelect): PedidoDoApp => ({
	id: r.id,
	clienteId: r.clienteId,
	recebidoEm: r.recebidoEm,
	pedidoId: r.pedidoId,
})

@injectable()
export class DrizzlePedidoDoAppRepository extends PedidoDoAppRepository {
	async insert(pedido: PedidoDoApp, tx: Transaction): Promise<void> {
		await tx.insert(pedidoEliminacaoDoApp).values(pedido)
	}

	async ultimoDoCliente(clienteId: string, tx?: Transaction): Promise<PedidoDoApp | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(pedidoEliminacaoDoApp)
			.where(eq(pedidoEliminacaoDoApp.clienteId, clienteId))
			.orderBy(desc(pedidoEliminacaoDoApp.recebidoEm), desc(pedidoEliminacaoDoApp.id))
			.limit(1)
		return row ? toPedido(row) : null
	}

	async findByIdForUpdate(id: string, tx: Transaction): Promise<PedidoDoApp | null> {
		const [row] = await tx
			.select()
			.from(pedidoEliminacaoDoApp)
			.where(eq(pedidoEliminacaoDoApp.id, id))
			.limit(1)
			.for('update')
		return row ? toPedido(row) : null
	}

	async naoAcolhidos(tx?: Transaction): Promise<PedidoDoApp[]> {
		const rows = await (tx ?? db)
			.select()
			.from(pedidoEliminacaoDoApp)
			.where(isNull(pedidoEliminacaoDoApp.pedidoId))
			.orderBy(asc(pedidoEliminacaoDoApp.recebidoEm))
		return rows.map(toPedido)
	}

	async vincular(id: string, pedidoId: string, tx: Transaction): Promise<void> {
		await tx.update(pedidoEliminacaoDoApp).set({ pedidoId }).where(eq(pedidoEliminacaoDoApp.id, id))
	}
}
