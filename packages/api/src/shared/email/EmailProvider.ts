import { EmailSchema } from '@shared/objects/Email'
import { BaseError } from '@shared/types/BaseError'
import type { EmailErrors } from './EmailErrors'

export interface EnvioDeEmail {
	readonly para: string
	readonly assunto: string
	readonly html: string
}

export function validarDestinatario(para: string): void {
	if (!EmailSchema.safeParse(para).success) {
		throw new BaseError<EmailErrors>('DESTINATARIO_INVALIDO', { para })
	}
}

/**
 * A porta por onde sai todo e-mail transacional: convite de acesso e, mais adiante, os
 * alertas do mapa (documento para revisar, pendência do correspondente, interesse novo,
 * solicitação administrativa, processo parado, retorno da Caixa, cliente sem contato).
 *
 * Quem decide se e quando um e-mail sai é o usecase — esta porta só entrega.
 */
export abstract class EmailProvider {
	abstract enviar(envio: EnvioDeEmail): Promise<void>
}
