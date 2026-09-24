import { AvaliarCreditoDaJornada, ObterJornada } from '@jornada/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o app do cliente chama. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/jornada', ObterJornada, {
		erros: { JORNADA_NAO_ENCONTRADA: 404 },
	})

	/**
	 * A consulta de crédito do passo de CPF. `POST` porque vai ao bureau e grava; repetida depois
	 * do resultado, só devolve onde a jornada está.
	 */
	rota.post('/jornada/credito', AvaliarCreditoDaJornada, {
		erros: { JORNADA_NAO_ENCONTRADA: 404 },
	})
}
