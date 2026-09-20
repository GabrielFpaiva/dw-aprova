import { injectable } from 'tsyringe-neo'
import { EmailProvider, type EnvioDeEmail, validarDestinatario } from './EmailProvider'

/** Guarda o que foi enviado, para o usecase ser testado sem rede nem chave de API. */
@injectable()
export class MockEmailProvider extends EmailProvider {
	readonly enviados: EnvioDeEmail[] = []

	async enviar(envio: EnvioDeEmail): Promise<void> {
		validarDestinatario(envio.para)

		this.enviados.push(envio)
	}
}
