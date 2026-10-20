import type { ApplicationErrors as ErrosDoCliente } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
import type { ClienteRepository } from '@cliente/repositories'
import type { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import type { JornadaRepository } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { z } from 'zod'

export const DecisaoComMotivoInputSchema = z.object({
	clienteId: z.uuid(),
	motivo: z.string().trim().min(3).max(500),
})
export const DecisaoComMotivoOutputSchema = z.object({ estado: z.enum(EstadoJornada) })

/**
 * O miolo da recusa e da liberação (task 29, frente 4): o cliente no alcance de quem decide, travado, e depois a
 * jornada, na ordem das outras escritas do cliente (J2). Fora do alcance responde como não existe.
 */
export async function decidirPreAprovacao(
	repos: { clientes: ClienteRepository; jornadas: JornadaRepository },
	clienteId: string,
	usuario: AuthenticatedUser,
	decidir: (jornada: Jornada) => void,
	tx: Transaction,
): Promise<{ jornada: Jornada; email: string | null }> {
	const cliente = await repos.clientes.findByIdForUpdate(clienteId, tx)
	if (!cliente || !alcanca(escopoDe(usuario), cliente.corretorId?.value ?? null)) {
		throw new BaseError<ErrosDoCliente>('CLIENTE_NAO_ENCONTRADO')
	}
	const jornada = await repos.jornadas.findByClienteIdForUpdate(cliente.id.value, tx)
	if (!jornada) throw new BaseError<ErrosDoCliente>('CLIENTE_NAO_ENCONTRADO')
	decidir(jornada)
	await repos.jornadas.save(jornada, tx)
	return { jornada, email: cliente.email }
}
