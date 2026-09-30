import type { Financeiro } from '@financeiro/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class FinanceiroRepository {
	/** O registro da negociação; há no máximo um (índice único `financeiro_negociacao_unico`). */
	abstract daNegociacao(negociacaoId: string, tx?: Transaction): Promise<Financeiro | null>

	/**
	 * O mesmo, travado até o fim da transação: quem registra uma etapa lê por aqui, e o segundo clique
	 * espera o primeiro e vê a etapa já avançada, em vez de gravar por cima.
	 */
	abstract daNegociacaoTravado(negociacaoId: string, tx: Transaction): Promise<Financeiro | null>

	/** Insere o novo ou atualiza o existente pelo id. */
	abstract salvar(financeiro: Financeiro, tx?: Transaction): Promise<void>
}
