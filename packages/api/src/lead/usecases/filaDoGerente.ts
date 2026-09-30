import type { Lead } from '@lead/entities'
import { ESTADOS_NA_FILA_DO_GERENTE } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
import type { NegociacaoRepository } from '@negociacao/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * O lead está na fila do Gerente pela régua da A02: estado da fila e sem negociação viva. Fora dela, não
 * há o que enviar nem o que aceitar (`LEAD_FORA_DA_FILA`). Quem chama já travou o que precisa: o aceite
 * trava o cliente antes, que é o recurso comum com a negociação que abre ao mesmo tempo (#151).
 */
export async function garantirNaFilaDoGerente(
	lead: Lead,
	negociacoes: NegociacaoRepository,
	tx: Transaction,
): Promise<void> {
	const naFila = (ESTADOS_NA_FILA_DO_GERENTE as readonly string[]).includes(lead.estado)
	const negociando = lead.clienteId ? await negociacoes.findAtivaDoCliente(lead.clienteId.value, tx) : null
	if (!naFila || negociando) throw new BaseError<ApplicationErrors>('LEAD_FORA_DA_FILA')
}
