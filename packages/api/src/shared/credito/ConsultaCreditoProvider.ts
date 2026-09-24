import { BaseError } from '@shared/types/BaseError'
import { TempoEsgotado } from '@shared/utils/comLimite'
import { FALHAS_DO_BUREAU } from './CreditoErrors'

/** O que o bureau responde. `FALHOU` não é resposta do bureau: é a falta dela. */
export type VeredictoDoBureau = 'LIBERADO' | 'BLOQUEADO'

/**
 * A porta da consulta de crédito (spec `2026-09-22-consulta-de-credito-design.md`).
 *
 * Só consulta. Reuso, gravação e o que fazer com o resultado são do `ConsultarCredito`. Falha de
 * bureau **lança** aqui (um `BaseError` de `FALHAS_DO_BUREAU`), e o usecase a transforma em
 * linha `FALHOU`.
 */
export abstract class ConsultaCreditoProvider {
	abstract consultar(cpf: string): Promise<VeredictoDoBureau>
}

/** Falha que vira `FALHOU` e volta na reconsulta. O resto é defeito e deve subir. */
export function ehFalhaDoBureau(erro: unknown): boolean {
	if (erro instanceof TempoEsgotado) return true
	return erro instanceof BaseError && (FALHAS_DO_BUREAU as readonly string[]).includes(erro.code)
}
