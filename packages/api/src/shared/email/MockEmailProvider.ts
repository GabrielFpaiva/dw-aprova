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
	private readonly chaves = new Set<string>()

	async enviar(envio: EnvioDeEmail): Promise<void> {
		validarDestinatario(envio.para)

		if (this.falham.has(envio.para)) {
			throw new BaseError<EmailErrors>('FALHA_NO_ENVIO', { para: envio.para })
		}

		// como o Resend: a mesma chave não entrega de novo (ele guarda a chave por 24 h)
		if (envio.idempotencia) {
			if (this.chaves.has(envio.idempotencia)) return
			this.chaves.add(envio.idempotencia)
		}
		this.enviados.push(envio)
	}
}
