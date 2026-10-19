import { ObterMeuInteresse, RegistrarInteresse } from '@interesse/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'

/** Rotas que o app do cliente chama. Fechadas enquanto não há app (`portaDoApp`, task 52). */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/interesses', RegistrarInteresse, {
		status: 201,
		middlewares: [portaDoApp],
		erros: {
			UNIDADE_INDISPONIVEL: 409,
			EMPREENDIMENTO_INDISPONIVEL: 409,
			INTERESSE_JA_REGISTRADO: 409,
		},
	})
	/** Singular, como `/negociacao`: o interesse aberto mais recente do cliente (task 31). Leitura, sem `portaDoApp`. */
	rota.get('/interesse', ObterMeuInteresse, { erros: { INTERESSE_NAO_ENCONTRADO: 404 } })
}
