import type { RouteRegistrar } from '@shared/http/App'
import { TrafegoDoGerente } from '@trafego/usecases'

/** A aba Tráfego (task 130.6). */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/hub/gerente/trafego', TrafegoDoGerente)
}
