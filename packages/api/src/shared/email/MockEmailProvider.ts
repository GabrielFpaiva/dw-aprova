import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import type { EmailErrors } from './EmailErrors'
import { EmailProvider, type EnvioDeEmail, validarDestinatario } from './EmailProvider'

/** Guarda o que foi enviado, para o usecase ser testado sem rede nem chave de API. */
@injectable()
export class MockEmailProvider extends EmailProvider {
	/** Toda chamada que chegou ao provedor. */
	readonly enviados: EnvioDeEmail[] = []
	/** O que chegaria à caixa de quem recebe: a chamada repetida com a mesma chave não entra. */
	readonly entregues: EnvioDeEmail[] = []

	/** Destinatários que fazem o envio falhar como o provedor fora do ar, para exercitar a nova tentativa. */
	readonly falham = new Set<string>()
	private readonly chaves = new Set<string>()

	async enviar(envio: EnvioDeEmail): Promise<void> {
		validarDestinatario(envio.para)

		if (this.falham.has(envio.para)) {
			throw new BaseError<EmailErrors>('FALHA_NO_ENVIO', { para: envio.para })
		}

		this.enviados.push(envio)
		// como o Resend: a mesma chave não entrega de novo (ele guarda a chave por 24 h)
		if (envio.idempotencia && this.chaves.has(envio.idempotencia)) return
		if (envio.idempotencia) this.chaves.add(envio.idempotencia)
		this.entregues.push(envio)
	}
}
