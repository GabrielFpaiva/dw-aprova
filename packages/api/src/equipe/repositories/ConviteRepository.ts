import type { Convite } from '@equipe/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ConviteRepository {
	/**
	 * A busca é pelo hash: o token em claro nunca esteve guardado, então o usecase recebe o
	 * token do link, calcula o hash e pergunta por ele.
	 */
	abstract findByTokenHash(tokenHash: string, tx?: Transaction): Promise<Convite | null>
	/** Só o que ainda não foi aceito. Convite aceito é histórico, não pendência. */
	abstract findPendentePorEmail(email: string, tx?: Transaction): Promise<Convite | null>
	abstract insert(convite: Convite, tx?: Transaction): Promise<void>
	abstract save(convite: Convite, tx?: Transaction): Promise<void>
}
