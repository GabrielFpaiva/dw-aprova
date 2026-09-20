import type { Jornada } from '@jornada/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class JornadaRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Jornada | null>
	abstract findByClienteId(clienteId: string, tx?: Transaction): Promise<Jornada | null>

	/** Serializa decisões sobre o mesmo agregado até o commit. */
	findByClienteIdForUpdate(clienteId: string, tx: Transaction): Promise<Jornada | null> {
		return this.findByClienteId(clienteId, tx)
	}
	abstract save(jornada: Jornada, tx?: Transaction): Promise<void>
}
