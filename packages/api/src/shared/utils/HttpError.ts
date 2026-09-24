import { BaseError } from '@shared/types/BaseError'
import { ZodError } from 'zod'

export interface HttpErrorResponse {
	/** O código, e os `publicDetails` do erro quando a rota o mapeou. */
	body: { error: string } & Readonly<Record<string, string>>
	status: number
}

/**
 * Traduz um erro em resposta HTTP.
 *
 * Só um código de domínio explicitamente mapeado vira 4xx. Qualquer outra coisa é 500:
 * falha de banco, bug de programação e erro desconhecido são problema do servidor, e
 * devolvê-los como 400 esconderia a falha do monitoramento e impediria proxy e cliente
 * de aplicarem o retry que eles já fazem para 5xx.
 *
 * O erro mapeado leva ao corpo os `publicDetails` dele, e nunca o `details`, que é interno. O
 * código vai por último, para nenhum detalhe o sobrescrever.
 */
export function toHttpResponse(error: unknown, statusByCode: Record<string, number>): HttpErrorResponse {
	if (error instanceof ZodError) {
		return { body: { error: 'ENTRADA_INVALIDA' }, status: 400 }
	}

	if (error instanceof BaseError) {
		const status = statusByCode[error.code]
		if (status !== undefined) {
			return { body: { ...error.publicDetails, error: error.code }, status }
		}
	}

	return { body: { error: 'ERRO_INESPERADO' }, status: 500 }
}
