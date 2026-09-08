import type { EscopoDeClientes } from '@cliente/objects'
import type { Lead } from '@lead/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class LeadRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Lead | null>
	abstract findByClienteId(clienteId: string, tx?: Transaction): Promise<Lead | null>
	abstract findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Lead[]>
	abstract save(lead: Lead, tx?: Transaction): Promise<void>
}
