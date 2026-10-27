import { EmailSchema } from '@shared/objects/Email'
import { BaseError } from '@shared/types/BaseError'
import type { EmailErrors } from './EmailErrors'

export interface EnvioDeEmail {
	readonly para: string
	readonly assunto: string
	readonly html: string
	/** A mesma mensagem em texto puro, para o cliente de e-mail que não mostra HTML (o `texto` do `layoutDoEmail`). */
	readonly texto?: string
	/**
	 * A mesma chave para o mesmo envio lógico: o provedor entrega uma vez só, mesmo que a
	 * requisição se repita (Resend: cabeçalho `Idempotency-Key`, guardado por 24 h). Quem chama
	 * garante que a mesma chave só volta com o mesmo conteúdo — outro conteúdo com a mesma chave o
	 * Resend recusa (409).
	 */
	readonly idempotencia?: string
	/** Cancela a requisição ao provedor: quem desiste de esperar não deixa o envio correndo solto. */
	readonly sinal?: AbortSignal
}

export function validarDestinatario(para: string): void {
	if (!EmailSchema.safeParse(para).success) {
		throw new BaseError<EmailErrors>('DESTINATARIO_INVALIDO', { para })
	}
}

/**
 * A porta por onde sai todo e-mail transacional: convite de acesso e, mais adiante, os
 * alertas do mapa (documento para revisar, pendência do correspondente, interesse novo,
 * solicitação ao Gerente, processo parado, retorno da Caixa, cliente sem contato).
 *
 * Quem decide se e quando um e-mail sai é o usecase — esta porta só entrega.
 */
export abstract class EmailProvider {
	abstract enviar(envio: EnvioDeEmail): Promise<void>
}
