import { injectable } from 'tsyringe-neo'
import { CarteiraDoCorretor, type CarteiraMovida, type ClienteMovido } from './CarteiraDoCorretor'

/**
 * Sem as tabelas de cliente aqui: o teste diz quanto cada corretor atende (`definir`), e a
 * transferência soma no destino. A regra de o que é vivo mora na versão Drizzle, provada no Postgres.
 */
@injectable()
export class MockCarteiraDoCorretor extends CarteiraDoCorretor {
	private readonly tamanhos = new Map<string, number>()

	definir(corretorId: string, tamanho: number): void {
		this.tamanhos.set(corretorId, tamanho)
	}

	async tamanho(corretorId: string): Promise<number> {
		return this.tamanhos.get(corretorId) ?? 0
	}

	async tamanhosPorCorretor(corretorIds: string[]): Promise<Map<string, number>> {
		return new Map(corretorIds.map(id => [id, this.tamanhos.get(id) ?? 0]))
	}

	/** No mock, a carga é o tamanho que o teste definiu. */
	async emAtendimento(corretorIds: string[]): Promise<Map<string, number>> {
		return new Map(corretorIds.map(id => [id, this.tamanhos.get(id) ?? 0]))
	}

	async transferir(origemId: string, destinoId: string): Promise<CarteiraMovida> {
		const movidos = this.tamanhos.get(origemId) ?? 0
		this.tamanhos.set(destinoId, (this.tamanhos.get(destinoId) ?? 0) + movidos)
		this.tamanhos.set(origemId, 0)
		return { clientes: movidos, negociacoes: 0, interesses: 0, visitas: 0, leads: 0 }
	}

	/** Os clientes que passaram por `transferirCliente`, com o destino: o teste do aceite confere aqui. */
	readonly clientesTransferidos = new Map<string, string>()

	async transferirCliente(clienteId: string, destinoId: string): Promise<ClienteMovido> {
		const deId = this.clientesTransferidos.get(clienteId) ?? null
		this.clientesTransferidos.set(clienteId, destinoId)
		return { deId, negociacoes: 0, interesses: 0, visitas: 0 }
	}
}
