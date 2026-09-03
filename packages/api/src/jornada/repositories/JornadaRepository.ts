import type { Jornada } from '@jornada/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class JornadaRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Jornada | null>
	abstract findByClienteId(clienteId: string, tx?: Transaction): Promise<Jornada | null>
	abstract save(jornada: Jornada, tx?: Transaction): Promise<void>
}
