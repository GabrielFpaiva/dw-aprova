import { RegistrarDispositivo, RemoverDispositivo } from '@dispositivo/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o app do cliente chama, com o token curto da identificação. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/dispositivos', RegistrarDispositivo, {})
	rota.delete('/dispositivos', RemoverDispositivo, {
		erros: { DISPOSITIVO_NAO_ENCONTRADO: 404 },
	})
}
