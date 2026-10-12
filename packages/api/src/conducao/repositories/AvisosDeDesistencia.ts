import type { Transaction } from '@shared/types/UnitOfWork'

/** O aviso de desistência que o Gerente ainda não tratou (task 35). */
export interface AvisoDeDesistenciaPendente {
	motivo: string
	/** O nome de quem avisou, como a trilha guardou; nulo no evento sem nome. */
	por: string | null
	em: Date
}

/**
 * O aviso de desistência pendente de uma negociação, lido da trilha (task 35). Não há estado de "aviso
 * tratado" (decisão 7a: é aviso, não solicitação): o aviso mais recente está pendente quando é mais novo
 * que o último `manter_venda` da mesma negociação. A regra mora em `AVISO_PENDENTE`, que a A01 e a A06 do
 * Gerente também usam.
 */
export abstract class AvisosDeDesistencia {
	abstract pendente(negociacaoId: string, tx?: Transaction): Promise<AvisoDeDesistenciaPendente | null>
}
