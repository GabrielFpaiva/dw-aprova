import type { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import type { Pagina } from '@shared/objects'
import { injectable } from 'tsyringe-neo'
import { ClienteRepository } from './ClienteRepository'

@injectable()
export class MockClienteRepository extends ClienteRepository {
	private readonly registros = new Map<string, Cliente>()
	/** O aceite dos termos não está na entidade: só o banco o guarda, e o mock, aqui. */
	readonly aceites = new Map<string, { versao: string; em: Date }>()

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

	/**
	 * A entidade não carrega `createdAt`, então o mais novo primeiro aqui é a ordem de
	 * inserção invertida — que é o que o `Map` preserva e o mais perto do `ORDER BY
	 * created_at DESC` do Drizzle sem inventar um relógio.
	 */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina): Promise<Cliente[]> {
		if (escopo.tipo === 'NENHUM') return []
		/**
		 * O mock não conhece negociação, então o correspondente não alcança ninguém por aqui.
		 * Quem prova o alcance dele é o teste de integração do `DrizzleClienteRepository` — este
		 * mock existe para os testes de usecase, onde o assunto é permissão, não SQL.
		 */
		if (escopo.tipo === 'ATRIBUIDOS') return []

		const todos = [...this.registros.values()].reverse()
		const noEscopo =
			escopo.tipo === 'TODOS'
				? todos
				: todos.filter(cliente => cliente.corretorId?.value === escopo.corretorId)

		return noEscopo.slice(pagina.offset, pagina.offset + pagina.limite)
	}

	/** Mesmo contrato do Drizzle, com a mesma limitação do `findMany`: sem negociação, sem alcance. */
	async findNoEscopo(id: string, escopo: EscopoDeClientes): Promise<Cliente | null> {
		const cliente = await this.findById(id)
		if (!cliente) return null

		switch (escopo.tipo) {
			case 'TODOS':
				return cliente
			case 'CARTEIRA':
				return cliente.corretorId?.value === escopo.corretorId ? cliente : null
			case 'ATRIBUIDOS':
				return null
			case 'NENHUM':
				return null
		}
	}

	async save(cliente: Cliente): Promise<void> {
		this.registros.set(cliente.id.value, cliente)
	}

	/** Sem concorrência de verdade aqui: o mock só precisa respeitar a mesma regra do CPF. */
	async atribuirCorretorSeVazio(clienteId: string, corretorId: string): Promise<boolean> {
		const cliente = await this.findById(clienteId)
		if (!cliente || cliente.corretorId) return false
		cliente.atribuirCorretor(corretorId)
		await this.save(cliente)
		return true
	}

	async insertOrFind(cliente: Cliente): Promise<Cliente> {
		const existente = await this.findByCpf(cliente.cpf.value)
		if (existente) return existente

		await this.save(cliente)
		return cliente
	}

	async registrarAceiteDosTermos(clienteId: string, aceite: { versao: string; em: Date }): Promise<void> {
		const atual = this.aceites.get(clienteId)
		if (atual && atual.em >= aceite.em) return
		this.aceites.set(clienteId, aceite)
	}
}
