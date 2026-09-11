import { ObterMinhaNegociacao } from '@negociacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rota que o app do cliente chama. Singular: o cliente tem no máximo uma ativa. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/negociacao', ObterMinhaNegociacao, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404, UNIDADE_INDISPONIVEL: 409 },
	})
}
