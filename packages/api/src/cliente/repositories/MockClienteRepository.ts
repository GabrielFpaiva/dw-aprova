import type { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import { injectable } from 'tsyringe-neo'
import { ClienteRepository } from './ClienteRepository'

@injectable()
export class MockClienteRepository extends ClienteRepository {
	private readonly registros = new Map<string, Cliente>()

	async findById(id: string): Promise<Cliente | null> {
		return this.registros.get(id) ?? null
	}

	async findByCpf(cpf: string): Promise<Cliente | null> {
		const procurado = cpf.replace(/\D/g, '')
		for (const cliente of this.registros.values()) {
			if (cliente.cpf.value === procurado) return cliente
		}
		return null
	}

	async findMany(escopo: EscopoDeClientes): Promise<Cliente[]> {
		const todos = [...this.registros.values()]
		if (escopo.tipo === 'NENHUM') return []
		if (escopo.tipo === 'TODOS') return todos
		return todos.filter(cliente => cliente.corretorId?.value === escopo.corretorId)
	}

	async save(cliente: Cliente): Promise<void> {
		this.registros.set(cliente.id.value, cliente)
	}

	/** Sem concorrência de verdade aqui: o mock só precisa respeitar a mesma regra do CPF. */
	async insertOrFind(cliente: Cliente): Promise<Cliente> {
		const existente = await this.findByCpf(cliente.cpf.value)
		if (existente) return existente

		await this.save(cliente)
		return cliente
	}
}
