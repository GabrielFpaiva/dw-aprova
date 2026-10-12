import { RegistrarDispositivo, RemoverDispositivo } from '@dispositivo/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'

/**
 * Rotas que o app do cliente chama, com o token curto da identificação. Fechadas enquanto não há app
 * (`portaDoApp`, task 52).
 *
 * A remoção é `POST`, e não `DELETE`, por dois motivos que apontam para o mesmo lado:
 * `Router.montarEntrada` (`shared/http/Router.ts:75`) **não lê corpo em `DELETE`**, então o token
 * só chegaria pela URL — e token de push é credencial de entrega, que em URL fica em log de
 * acesso e de proxy. O resto deste módulo tira o token até da auditoria; não faria sentido
 * publicá-lo na query string.
 */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/dispositivos', RegistrarDispositivo, { middlewares: [portaDoApp] })
	rota.post('/dispositivos/remocao', RemoverDispositivo, {
		middlewares: [portaDoApp],
		erros: { DISPOSITIVO_NAO_ENCONTRADO: 404 },
	})
}
