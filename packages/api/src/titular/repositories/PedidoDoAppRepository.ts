import type { Transaction } from '@shared/types/UnitOfWork'

/** O pedido de exclusão que o cliente abriu no app; `pedidoId` nulo até a equipe acolher (vira `pedido_titular`). */
export interface PedidoDoApp {
	id: string
	clienteId: string
	recebidoEm: Date
	pedidoId: string | null
}

export abstract class PedidoDoAppRepository {
	abstract insert(pedido: PedidoDoApp, tx: Transaction): Promise<void>

	/** O mais recente do cliente, acolhido ou não. */
	abstract ultimoDoCliente(clienteId: string, tx?: Transaction): Promise<PedidoDoApp | null>

	abstract findByIdForUpdate(id: string, tx: Transaction): Promise<PedidoDoApp | null>

	/** Os que esperam a equipe, do mais antigo ao mais novo. */
	abstract naoAcolhidos(tx?: Transaction): Promise<PedidoDoApp[]>

	abstract vincular(id: string, pedidoId: string, tx: Transaction): Promise<void>
}
