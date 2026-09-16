import { AvancarInteresse, EncerrarInteresse, ListarInteresses } from '@interesse/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/interesses', ListarInteresses)
	rota.patch('/interesses/:id/etapa', AvancarInteresse, {
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_INTERESSE_INVALIDA: 409,
		},
	})
	rota.post('/interesses/:id/encerrar', EncerrarInteresse, {
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_INTERESSE_INVALIDA: 409,
		},
	})
}
