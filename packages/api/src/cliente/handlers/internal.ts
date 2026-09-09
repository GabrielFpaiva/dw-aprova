import { ListarClientes, ObterCliente } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/clientes', ListarClientes)
	rota.get('/clientes/:id', ObterCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
}
