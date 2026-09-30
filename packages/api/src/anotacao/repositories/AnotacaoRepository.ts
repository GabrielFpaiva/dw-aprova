import type { Anotacao } from '@anotacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class AnotacaoRepository {
	/** Só insere: a anotação não muda depois de escrita. */
	abstract save(anotacao: Anotacao, tx?: Transaction): Promise<void>

	/** As anotações de uma negociação, da mais antiga para a mais nova. */
	abstract daNegociacao(negociacaoId: string, tx?: Transaction): Promise<Anotacao[]>
}
