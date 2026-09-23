import { RegistrarDispositivo, RemoverDispositivo } from '@dispositivo/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * Rotas que o app do cliente chama, com o token curto da identificação.
 *
 * A remoção é `POST`, e não `DELETE`, por dois motivos que apontam para o mesmo lado:
 * `Router.montarEntrada` (`shared/http/Router.ts:75`) **não lê corpo em `DELETE`**, então o token
 * só chegaria pela URL — e token de push é credencial de entrega, que em URL fica em log de
 * acesso e de proxy. O resto deste módulo tira o token até da auditoria; não faria sentido
 * publicá-lo na query string.
 */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/dispositivos', RegistrarDispositivo, {})
	rota.post('/dispositivos/remocao', RemoverDispositivo, {
		erros: { DISPOSITIVO_NAO_ENCONTRADO: 404 },
	})
}
