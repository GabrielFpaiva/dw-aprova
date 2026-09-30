import { alcanca, type EscopoDeClientes } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { Lead } from '@lead/entities'
import type { Pagina } from '@shared/objects'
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
		/** O correspondente entra depois que a venda começa: lead não é dele. */
		if (escopo.tipo === 'ATRIBUIDOS') return null

		const lead = this.registros.get(id)
		if (!lead) return null

		if (escopo.tipo === 'TODOS') return lead
		return (await this.naCarteira(lead, escopo)) ? lead : null
	}

	/** O lead da captura (sem cliente) é da carteira do responsável que aceitou o envio (task 63). */
	private async naCarteira(lead: Lead, escopo: EscopoDeClientes): Promise<boolean> {
		if (!lead.clienteId) return alcanca(escopo, lead.responsavelId?.value ?? null)
		const cliente = await this.clienteRepository.findById(lead.clienteId.value)
		return alcanca(escopo, cliente?.corretorId?.value ?? null)
	}

	async findByIdNoEscopo(id: string): Promise<Lead | null> {
		return this.registros.get(id) ?? null
	}

	async findByClienteId(clienteId: string): Promise<Lead | null> {
		for (const lead of this.registros.values()) {
			if (lead.clienteId?.value === clienteId) return lead
		}
		return null
	}

	/** Mais novo primeiro pela ordem de inserção, como no `MockClienteRepository`. */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina): Promise<Lead[]> {
		if (escopo.tipo === 'NENHUM') return []
		/** O correspondente entra depois que a venda começa: lead não é dele. */
		if (escopo.tipo === 'ATRIBUIDOS') return []

		const todos = [...this.registros.values()].reverse()

		const noEscopo: Lead[] = []
		for (const lead of todos) {
			if (escopo.tipo === 'TODOS') {
				noEscopo.push(lead)
				continue
			}

			if (await this.naCarteira(lead, escopo)) noEscopo.push(lead)
		}

		return noEscopo.slice(pagina.offset, pagina.offset + pagina.limite)
	}

	async save(lead: Lead): Promise<void> {
		this.registros.set(lead.id.value, lead)
	}

	/** O mock guarda a própria entidade: o responsável já está nela. */
	async gravarResponsavel(lead: Lead): Promise<void> {
		this.registros.set(lead.id.value, lead)
	}

	async salvarTriagem(lead: Lead): Promise<void> {
		this.registros.set(lead.id.value, lead)
	}

	/** Sem concorrência de verdade aqui: o mock só precisa respeitar o um-lead-por-cliente. */
	async insertOrFind(lead: Lead): Promise<Lead> {
		const existente = lead.clienteId ? await this.findByClienteId(lead.clienteId.value) : null
		if (existente) return existente

		await this.save(lead)
		return lead
	}

	/** O um-por-telefone da captura, como o índice parcial do Drizzle. */
	async capturar(lead: Lead): Promise<Lead> {
		for (const existente of this.registros.values()) {
			if (!existente.clienteId && existente.telefone === lead.telefone) return existente
		}
		await this.save(lead)
		return lead
	}
}
