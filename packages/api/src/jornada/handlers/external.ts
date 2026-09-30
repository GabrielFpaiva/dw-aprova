import { AvaliarCreditoDaJornada, ObterJornada } from '@jornada/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o app do cliente chama. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/jornada', ObterJornada, {
		erros: { JORNADA_NAO_ENCONTRADA: 404 },
	})

	/**
	 * O passo de crédito depois do CPF. Desde a task 58 não vai ao bureau: tira a jornada de
	 * `CPF_INFORMADO` e segue. `POST` porque grava; repetida, só devolve onde a jornada está.
	 */
	rota.post('/jornada/credito', AvaliarCreditoDaJornada, {
		erros: { JORNADA_NAO_ENCONTRADA: 404 },
	})
}
