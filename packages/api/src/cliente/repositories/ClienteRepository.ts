import type { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ClienteRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Cliente | null>
	abstract findByCpf(cpf: string, tx?: Transaction): Promise<Cliente | null>
	abstract findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente[]>
	abstract save(cliente: Cliente, tx?: Transaction): Promise<void>
}
