import { injectable } from 'tsyringe-neo'
import { ProvaDeVidaProvider } from './ProvaDeVidaProvider'

/** A identidade ligada: o app confere no celular e manda o resultado a `POST /identidade`. */
@injectable()
export class IdentidadeNoCelular extends ProvaDeVidaProvider {
	readonly configurado = true
}
