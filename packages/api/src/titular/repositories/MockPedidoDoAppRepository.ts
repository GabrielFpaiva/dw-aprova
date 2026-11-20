import { injectable } from 'tsyringe-neo'
import { type PedidoDoApp, PedidoDoAppRepository } from './PedidoDoAppRepository'

@injectable()
export class MockPedidoDoAppRepository extends PedidoDoAppRepository {
	private readonly registros = new Map<string, PedidoDoApp>()

	async insert(pedido: PedidoDoApp): Promise<void> {
		this.registros.set(pedido.id, { ...pedido })
	}

	async ultimoDoCliente(clienteId: string): Promise<PedidoDoApp | null> {
		const ultimo = [...this.registros.values()]
			.filter(p => p.clienteId === clienteId)
			.sort((a, b) => b.recebidoEm.getTime() - a.recebidoEm.getTime())[0]
		return ultimo ? { ...ultimo } : null
	}

	async findByIdForUpdate(id: string): Promise<PedidoDoApp | null> {
		const p = this.registros.get(id)
		return p ? { ...p } : null
	}

	async naoAcolhidos(): Promise<PedidoDoApp[]> {
		return [...this.registros.values()]
			.filter(p => p.pedidoId === null)
			.sort((a, b) => a.recebidoEm.getTime() - b.recebidoEm.getTime())
			.map(p => ({ ...p }))
	}

	async vincular(id: string, pedidoId: string): Promise<void> {
		const p = this.registros.get(id)
		if (p) p.pedidoId = pedidoId
	}
}
