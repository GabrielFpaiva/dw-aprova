import { BaseError } from '@shared/types/BaseError'

export type ProvaDeVidaErrors =
	| 'PROVA_DE_VIDA_NAO_CONFIGURADA'
	| 'PROVA_DE_VIDA_INDISPONIVEL'
	| 'DOCUMENTO_SEM_IMAGEM'
	/** A imagem do documento acima do teto de leitura: recusa do próprio arquivo, não falha que passa (J6). */
	| 'IMAGEM_ACIMA_DO_TETO'

/**
 * A falha que é da Didit inteira, e não de uma sessão (revisor da #300): sem status (rede, tempo esgotado), chave
 * recusada (401, 403), limite (429) e 5xx. Nela, a rotina para a rodada; o 404 (a sessão que a Didit não conhece:
 * aberta com outra chave, apagada no console) é da sessão, e a rodada segue com as outras.
 */
export function falhaDaDiditInteira(erro: unknown): boolean {
	if (!(erro instanceof BaseError) || erro.code !== 'PROVA_DE_VIDA_INDISPONIVEL') return false
	const status = (erro.details as { status?: unknown } | undefined)?.status
	if (typeof status !== 'number') return true
	return status === 401 || status === 403 || status === 429 || status >= 500
}
