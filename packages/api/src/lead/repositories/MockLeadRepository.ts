import { alcanca, type EscopoDeClientes } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { Lead } from '@lead/entities'
import { injectable } from 'tsyringe-neo'
import { LeadRepository } from './LeadRepository'

/**
 * O escopo do lead é o escopo do cliente dele, e o mock não tem join — então ele pergunta ao
 * repositório de cliente, que é a mesma pergunta que o `INNER JOIN` do Drizzle faz. Guardar
 * o corretor aqui dentro seria uma segunda cópia da carteira, capaz de discordar da primeira.
 */
@injectable()
export class MockLeadRepository extends LeadRepository {
	private readonly registros = new Map<string, Lead>()

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	async findById(id: string, escopo: EscopoDeClientes): Promise<Lead | null> {
		const lead = this.registros.get(id)
		if (!lead) return null

		const cliente = await this.clienteRepository.findById(lead.clienteId.value)
		return alcanca(escopo, cliente?.corretorId?.value ?? null) ? lead : null
	}

	async findByIdNoEscopo(id: string): Promise<Lead | null> {
		return this.registros.get(id) ?? null
	}

	async findByClienteId(clienteId: string): Promise<Lead | null> {
		for (const lead of this.registros.values()) {
			if (lead.clienteId.value === clienteId) return lead
		}
		return null
	}

	async findMany(escopo: EscopoDeClientes): Promise<Lead[]> {
		if (escopo.tipo === 'NENHUM') return []

		const todos = [...this.registros.values()]
		if (escopo.tipo === 'TODOS') return todos

		const daCarteira: Lead[] = []
		for (const lead of todos) {
			const cliente = await this.clienteRepository.findById(lead.clienteId.value)
			if (cliente?.corretorId?.value === escopo.corretorId) daCarteira.push(lead)
		}
		return daCarteira
	}

	async save(lead: Lead): Promise<void> {
		this.registros.set(lead.id.value, lead)
	}

	/** Sem concorrência de verdade aqui: o mock só precisa respeitar o um-lead-por-cliente. */
	async insertOrFind(lead: Lead): Promise<Lead> {
		const existente = await this.findByClienteId(lead.clienteId.value)
		if (existente) return existente

		await this.save(lead)
		return lead
	}
}
