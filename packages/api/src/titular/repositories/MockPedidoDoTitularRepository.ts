import { PedidoDoTitular } from '@titular/entities'
import { ESTADOS_FINAIS } from '@titular/enums'
import { injectable } from 'tsyringe-neo'
import { type EventoGravado, PedidoDoTitularRepository } from './PedidoDoTitularRepository'

/** Copia na escrita e na leitura, pelo caminho do `restore`. Ver a nota no mock do interesse. */
const copiar = (pedido: PedidoDoTitular): PedidoDoTitular => PedidoDoTitular.restore(pedido.props())

@injectable()
export class MockPedidoDoTitularRepository extends PedidoDoTitularRepository {
	private readonly registros = new Map<string, PedidoDoTitular>()
	private readonly historico: (EventoGravado & { pedidoId: string })[] = []

	async findById(id: string): Promise<PedidoDoTitular | null> {
		const guardado = this.registros.get(id)
		return guardado ? copiar(guardado) : null
	}

	async abertosDoLead(leadId: string): Promise<PedidoDoTitular[]> {
		return [...this.registros.values()]
			.filter(p => p.leadId?.value === leadId && !ESTADOS_FINAIS.has(p.estado))
			.sort((a, b) => a.id.value.localeCompare(b.id.value))
			.map(copiar)
	}

	async save(pedido: PedidoDoTitular): Promise<void> {
		this.registros.set(pedido.id.value, copiar(pedido))
		for (const evento of pedido.eventosNovos) this.historico.push({ ...evento, pedidoId: pedido.id.value })
		pedido.marcarEventosGravados()
	}

	async passarDoLeadAoCliente(leadId: string, clienteId: string): Promise<string[]> {
		const passaram: string[] = []
		for (const pedido of this.registros.values()) {
			if (pedido.leadId?.value !== leadId) continue
			pedido.passarAoCliente(clienteId)
			passaram.push(pedido.id.value)
		}
		return passaram
	}

	async eventos(pedidoId: string): Promise<EventoGravado[]> {
		return this.historico
			.filter(evento => evento.pedidoId === pedidoId)
			.map(({ pedidoId: _, ...evento }) => evento)
			.sort((a, b) => a.em.getTime() - b.em.getTime())
	}
}
