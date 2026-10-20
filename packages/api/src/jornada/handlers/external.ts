import { AvaliarCreditoDaJornada, InformarRenda, ObterJornada } from '@jornada/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'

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
		// fechada enquanto não há app (task 52); a leitura acima fica: sem token novo, não há o que ler
		middlewares: [portaDoApp],
		erros: { JORNADA_NAO_ENCONTRADA: 404 },
	})

	/** A 05B (task 29, frente 4): o cliente declara a renda. */
	rota.post('/jornada/renda', InformarRenda, {
		middlewares: [portaDoApp],
		erros: { JORNADA_NAO_ENCONTRADA: 404, TRANSICAO_INVALIDA: 409, RENDA_INVALIDA: 422 },
	})
}
