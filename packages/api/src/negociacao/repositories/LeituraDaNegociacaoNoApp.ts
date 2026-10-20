import type { Transaction } from '@shared/types/UnitOfWork'

/** O que a Minha compra mostra da negociação além do agregado (task 31, decisão 2). */
export interface DetalhesDaNegociacaoNoApp {
	atualizadaEm: Date
	corretorNome: string
	/** Só dígitos, com DDD; nulo sem WhatsApp cadastrado. */
	corretorWhatsapp: string | null
}

/**
 * Leitura só do app (plano R2): o agregado `Negociacao` não carrega o `updated_at` nem o nome do corretor, e nenhuma
 * regra decide com eles.
 */
export abstract class LeituraDaNegociacaoNoApp {
	abstract detalhes(negociacaoId: string, tx?: Transaction): Promise<DetalhesDaNegociacaoNoApp | null>
}
