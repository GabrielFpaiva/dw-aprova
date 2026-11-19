import { injectable } from 'tsyringe-neo'
import { ProvaDeVidaProvider } from './ProvaDeVidaProvider'

/**
 * O que produção recebe sem `IDENTIDADE_NO_CELULAR=true`: o `GET /jornada` manda ao explorar com a faixa, e
 * `POST /identidade` responde 404 `PROVA_DE_VIDA_NAO_CONFIGURADA`.
 */
@injectable()
export class ProvaDeVidaNaoConfigurada extends ProvaDeVidaProvider {
	readonly configurado = false
}
