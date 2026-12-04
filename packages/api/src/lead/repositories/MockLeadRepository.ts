import { alcanca, type EscopoDeClientes } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { Lead } from '@lead/entities'
import type { ApplicationErrors } from '@lead/errors'
import type { Pagina } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { type ApagadoComOLead, type LeadParaApagar, LeadRepository } from './LeadRepository'

/**
 * O escopo do lead é o escopo do cliente dele, e o mock não tem join — então ele pergunta ao
 * repositório de cliente, que é a mesma pergunta que o `INNER JOIN` do Drizzle faz. Guardar
 * o corretor aqui dentro seria uma segunda cópia da carteira, capaz de discordar da primeira.
 */
@injectable()
export class MockLeadRepository extends LeadRepository {
	private readonly registros = new Map<string, Lead>()
	/** Quando cada lead entrou no mock: a fusão (task 75) guarda a origem do mais antigo. */
	private readonly nascidos = new Map<string, Date>()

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
		if (!this.nascidos.has(lead.id.value)) this.nascidos.set(lead.id.value, new Date())
		this.registros.set(lead.id.value, lead)
	}

	async vincular(lead: Lead): Promise<void> {
		this.registros.set(lead.id.value, lead)
	}

	async fundir(mantido: Lead, descartadoId: string): Promise<void> {
		this.registros.set(mantido.id.value, mantido)
		this.registros.delete(descartadoId)
	}

	async criadoEm(id: string): Promise<Date | null> {
		return this.nascidos.get(id) ?? null
	}

	/** O um-por-telefone da captura, como o índice parcial do Drizzle: só entre os leads sem cliente. */
	async gravarContato(lead: Lead): Promise<void> {
		for (const outro of this.registros.values()) {
			if (lead.clienteId) break
			if (outro.id.value !== lead.id.value && !outro.clienteId && outro.telefone === lead.telefone) {
				throw new BaseError<ApplicationErrors>('TELEFONE_DE_OUTRO_LEAD', { id: lead.id.value })
			}
		}
		this.registros.set(lead.id.value, lead)
	}

	async existeOutroComTelefone(telefone: string, excetoId: string | null): Promise<boolean> {
		return [...this.registros.values()].some(l => l.id.value !== excetoId && l.telefone === telefone)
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

	async completarObservacao(id: string, observacao: string): Promise<void> {
		const lead = this.registros.get(id)
		if (!lead || lead.observacao) return
		// a entidade não tem como trocar a observação: a cópia com a observação nova faz o papel do UPDATE
		this.registros.set(id, Object.assign(Object.create(Object.getPrototypeOf(lead)), lead, { observacao }))
	}

	async trocarObservacao(id: string, observacao: string): Promise<void> {
		const lead = this.registros.get(id)
		if (lead)
			this.registros.set(id, Object.assign(Object.create(Object.getPrototypeOf(lead)), lead, { observacao }))
	}

	/** Sem auditoria, mensagem nem pedido no mock: o contato é o nascimento. */
	async travarParaApagar(id: string): Promise<LeadParaApagar | null> {
		const lead = this.registros.get(id)
		if (!lead) return null
		return {
			comCliente: lead.clienteId !== null,
			ultimoContato: this.nascidos.get(id) ?? new Date(0),
			envioVivo: false,
			pedidosAbertos: 0,
		}
	}

	async apagarSemCliente(id: string): Promise<ApagadoComOLead> {
		this.registros.delete(id)
		this.nascidos.delete(id)
		return { conversas: 0, envios: 0, notificacoes: 0, pedidos: 0 }
	}
}
