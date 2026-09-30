import type { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
import type { NegociacaoRepository } from '@negociacao/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * Os estados da fila do Gerente (A02): todos menos o encerrado. É o `ESTADOS_DA_FILA` das leituras do
 * Hub (`filaDoGerente.test.ts` compara), que a lista de triagens do correspondente (C01) também usa.
 */
export const ESTADOS_NA_FILA_DO_GERENTE: readonly EstadoLead[] = Object.values(EstadoLead).filter(
	e => e !== EstadoLead.SEM_POSSIBILIDADE,
)

/**
 * A régua da A02 (`NA_FILA_DO_GERENTE`) conferida na escrita, com o lead já travado (review da #187):
 * delegar, ou triar pela C01, o lead que saiu da fila (encerrado, ou com negociação viva) deixaria a
 * delegação onde nenhuma das duas listas a mostra. 409 `LEAD_FORA_DA_FILA`: a tela estava velha e relê.
 *
 * A negociação que começa ao mesmo tempo não espera por isto (ela trava o cliente, não o lead), e não
 * precisa: termina no mesmo lugar que a negociação que começa logo depois da delegação — a delegação
 * fica gravada no lead fora da fila e volta com ele (ver a spec da task 62).
 */
export async function exigirNaFilaDoGerente(
	lead: Lead,
	negociacoes: NegociacaoRepository,
	tx: Transaction,
): Promise<void> {
	const foraDaFila =
		!ESTADOS_NA_FILA_DO_GERENTE.includes(lead.estado) ||
		(lead.clienteId !== null && (await negociacoes.findAtivaDoCliente(lead.clienteId.value, tx)) !== null)
	if (foraDaFila) throw new BaseError<ApplicationErrors>('LEAD_FORA_DA_FILA')
}
