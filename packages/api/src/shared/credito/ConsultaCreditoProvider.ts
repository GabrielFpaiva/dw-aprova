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
	/**
	 * Se há bureau de verdade por trás. É a única fonte dessa decisão, sem flag à parte: sem bureau,
	 * o Hub cadastra sem jornada e o app fica em `CPF_INFORMADO`, como antes da consulta existir
	 * (decisão A do produto, 24/09). Deixar tudo `FALHOU` travaria todo cadastro do Hub até a
	 * credencial do Serasa chegar.
	 */
	abstract readonly configurado: boolean
	abstract consultar(cpf: string): Promise<VeredictoDoBureau>
}

/** Falha que vira `FALHOU` e volta na reconsulta. O resto é defeito e deve subir. */
export function ehFalhaDoBureau(erro: unknown): boolean {
	if (erro instanceof TempoEsgotado) return true
	return erro instanceof BaseError && (FALHAS_DO_BUREAU as readonly string[]).includes(erro.code)
}
