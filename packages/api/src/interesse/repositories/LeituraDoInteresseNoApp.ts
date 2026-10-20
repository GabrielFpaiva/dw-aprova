import type { Transaction } from '@shared/types/UnitOfWork'

/** O "Interesse enviado em dd/mm" da Minha compra (task 31, decisão 7). */
export interface InteresseNoApp {
	empreendimentoId: string
	empreendimentoNome: string
	bairro: string
	enviadoEm: Date
}

/**
 * Leitura só do app: o interesse aberto mais recente do cliente, com o nome e o bairro do prédio. O agregado
 * `Interesse` não carrega nenhum dos dois, e nada no domínio decide com eles.
 */
export abstract class LeituraDoInteresseNoApp {
	/** O mais recente fora de `ESTADOS_TERMINAIS` (plano R3), ou nulo. */
	abstract ultimoAberto(clienteId: string, tx?: Transaction): Promise<InteresseNoApp | null>
}
