import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import type { EmailErrors } from './EmailErrors'
import { EmailProvider, type EnvioDeEmail, validarDestinatario } from './EmailProvider'

/** Guarda o que foi enviado, para o usecase ser testado sem rede nem chave de API. */
@injectable()
export class MockEmailProvider extends EmailProvider {
	readonly enviados: EnvioDeEmail[] = []

	/** Destinatários que fazem o envio falhar como o provedor fora do ar, para exercitar a nova tentativa. */
	readonly falham = new Set<string>()

	async enviar(envio: EnvioDeEmail): Promise<void> {
		validarDestinatario(envio.para)

		if (this.falham.has(envio.para)) {
			throw new BaseError<EmailErrors>('FALHA_NO_ENVIO', { para: envio.para })
		}

		this.enviados.push(envio)
	}
}
