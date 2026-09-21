import { randomUUID } from 'node:crypto'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { type ContaErrors, ContasDeAcesso } from './ContasDeAcesso'
import type { Papel } from './Papel'

/**
 * Cria conta de mentira e lembra o que criou.
 *
 * Recusa e-mail repetido porque o Auth recusa: um mock mais permissivo que o serviço real
 * deixaria `AceitarConvite` passar no teste e falhar em produção, no caso em que alguém
 * convida um endereço que já tem conta.
 */
@injectable()
export class MockContasDeAcesso extends ContasDeAcesso {
	readonly criadas = new Map<string, string>()

	async criar({ email }: { email: string; senha: string; papel: Papel }): Promise<string> {
		if (this.criadas.has(email)) {
			throw new BaseError<ContaErrors>('EMAIL_JA_CADASTRADO', { email })
		}

		const id = randomUUID()
		this.criadas.set(email, id)
		return id
	}
}
