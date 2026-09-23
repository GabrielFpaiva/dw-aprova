import { injectable } from 'tsyringe-neo'
import { type EnvioDePush, PushProvider, type ResultadoDoPush, validarToken } from './PushProvider'

/**
 * Guarda o que foi enviado, para o consumidor da fila ser testado sem rede nem credencial.
 *
 * Os dois ganchos existem porque o consumidor tem três caminhos e todos precisam de prova:
 * entrega, token morto (que apaga o dispositivo) e falha temporária (que deixa o lembrete
 * pendente para a próxima rodada). Sem eles, só o caminho feliz seria testável.
 */
@injectable()
export class MockPushProvider extends PushProvider {
	readonly enviados: EnvioDePush[] = []

	/** Tokens que o transporte trata como mortos. */
	readonly mortos = new Set<string>()

	/** Tokens que fazem o envio falhar, para exercitar a nova tentativa. */
	readonly falham = new Set<string>()

	async enviar(envio: EnvioDePush): Promise<ResultadoDoPush> {
		validarToken(envio.token)

		if (this.falham.has(envio.token)) {
			throw new Error(`push de teste configurado para falhar: ${envio.token}`)
		}

		this.enviados.push(envio)

		return this.mortos.has(envio.token) ? 'TOKEN_MORTO' : 'ENTREGUE'
	}
}
