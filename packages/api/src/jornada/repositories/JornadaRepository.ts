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

	/**
	 * Grava a jornada só se o cliente ainda não tem uma (task 29, frente 3: ela nasce na verificação do código). Diz se
	 * gravou. Sem exceção na disputa: o `on conflict do nothing` não aborta a transação de quem chama, como a
	 * violação de unicidade abortaria no Postgres.
	 */
	abstract iniciarSeAusente(jornada: Jornada, tx: Transaction): Promise<boolean>
}
