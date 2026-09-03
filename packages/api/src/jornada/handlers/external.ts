import { ObterJornada } from '@jornada/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o app do cliente chama. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/jornada', ObterJornada, {
		erros: { JORNADA_NAO_ENCONTRADA: 404 },
	})
}
