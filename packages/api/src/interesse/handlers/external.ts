import { RegistrarInteresse } from '@interesse/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o app do cliente chama. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/interesses', RegistrarInteresse, {
		status: 201,
		erros: {
			UNIDADE_INDISPONIVEL: 409,
			EMPREENDIMENTO_INDISPONIVEL: 409,
			INTERESSE_JA_REGISTRADO: 409,
		},
	})
}
