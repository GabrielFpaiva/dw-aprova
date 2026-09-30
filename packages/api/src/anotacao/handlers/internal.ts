import { AnotarEtapa } from '@anotacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama: a B08 do corretor e a C02 do correspondente. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes/:id/anotacoes', AnotarEtapa, {
		status: 201,
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			/** O schema já recusa antes; fica mapeado para quem chegar à entidade por outro caminho. */
			ANOTACAO_INVALIDA: 400,
		},
	})
}
