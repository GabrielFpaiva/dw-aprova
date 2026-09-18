import type { RouteRegistrar } from '@shared/http/App'
import { ObterMeuFinanciamento } from '../usecases'
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/financiamento', ObterMeuFinanciamento, { erros: { PROCESSO_NAO_ENCONTRADO: 404 } })
}
