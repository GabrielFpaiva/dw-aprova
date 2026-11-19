import { injectable } from 'tsyringe-neo'
import { ProvaDeVidaProvider } from './ProvaDeVidaProvider'

/** PNG 1×1 válido: o `pdf-lib` embute de verdade, e o documento de teste vira PDF como o de produção. */
export const DOCUMENTO_DE_TESTE = Uint8Array.from(
	Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
		'base64',
	),
)

/**
 * A porta dos testes e do dev. `configurado` é mutável para o e2e do app (plano P1): o `api-percurso.ts` o registra
 * desligado, e o leitor (`POST /prova-de-vida`) o liga.
 */
@injectable()
export class MockProvaDeVidaProvider extends ProvaDeVidaProvider {
	configurado = true
}
