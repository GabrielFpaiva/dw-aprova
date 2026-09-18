import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { Solicitacao } from '@solicitacao/entities'
import type { EstadoSolicitacao } from '@solicitacao/enums'

export interface FiltroSolicitacao {
	/** A fila do corretor: só o que ele pediu. Ausente significa "de todo mundo". */
	solicitanteId?: string
	estado?: EstadoSolicitacao
}

export abstract class SolicitacaoRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Solicitacao | null>

	/** Serializa decisões sobre o mesmo agregado até o commit. */
	findByIdForUpdate(id: string, tx: Transaction): Promise<Solicitacao | null> {
		return this.findById(id, tx)
	}

	/** Uma por negociação, e é o índice único parcial que garante. */
	abstract findPendenteDaNegociacao(negociacaoId: string, tx?: Transaction): Promise<Solicitacao | null>

	abstract findMany(filtro: FiltroSolicitacao, pagina: Pagina, tx?: Transaction): Promise<Solicitacao[]>

	abstract save(solicitacao: Solicitacao, tx?: Transaction): Promise<void>
}
