import type { ApplicationErrors } from '@rotina/errors'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { z } from 'zod'

export const SinalOutputSchema = z.object({ sinalizado: z.literal(true) })

/**
 * Grava o sinal e traduz a derrota no índice `evento_sinal_unico` em `JA_SINALIZADO`: é a outra
 * execução da rotina que chegou antes, não uma falha.
 */
export async function sinalizarUmaVez(gravar: () => Promise<void>): Promise<{ sinalizado: true }> {
	const { error } = await tryCatchAsync(gravar)
	if (error) {
		if (ehViolacaoDeUnicidade(error, CONSTRAINT.EVENTO_SINAL_UNICO)) {
			throw new BaseError<ApplicationErrors>('JA_SINALIZADO')
		}
		throw error
	}
	return { sinalizado: true }
}
