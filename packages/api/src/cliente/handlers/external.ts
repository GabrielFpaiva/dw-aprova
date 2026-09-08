import { IdentificarCliente } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o app do cliente chama. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/clientes/identificacao', IdentificarCliente)
}
