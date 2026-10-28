import {
	AvaliarCreditoDaJornada,
	CriarConta,
	EnviarParaAnalise,
	InformarContatoDaJornada,
	InformarRenda,
	ObterJornada,
} from '@jornada/usecases'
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

	/** O "Mandar para a análise" da 05F (task 29, frente 4). Repetido em `EM_ANALISE`, devolve o estado. */
	rota.post('/jornada/analise', EnviarParaAnalise, {
		middlewares: [portaDoApp],
		erros: { JORNADA_NAO_ENCONTRADA: 404, DOCUMENTOS_INCOMPLETOS: 409, TRANSICAO_INVALIDA: 409 },
	})

	/**
	 * Os dados de contato (task 119, D-3): nome e WhatsApp em qualquer estado da jornada. Nunca recusa por telefone de
	 * outro lead (D-13).
	 */
	rota.post('/jornada/contato', InformarContatoDaJornada, {
		middlewares: [portaDoApp],
		erros: { JORNADA_NAO_ENCONTRADA: 404 },
	})

	/**
	 * A 05H cria a conta sem corpo, com o contato que o cadastro já tem (task 119, D-3); o corpo com nome e WhatsApp, da
	 * 05K antiga, segue aceito. Repetido em `CONTA_CRIADA`, devolve o estado.
	 */
	rota.post('/jornada/conta', CriarConta, {
		middlewares: [portaDoApp],
		erros: {
			JORNADA_NAO_ENCONTRADA: 404,
			TRANSICAO_INVALIDA: 409,
			TELEFONE_DE_OUTRO_LEAD: 409,
			CONTATO_NAO_INFORMADO: 409,
		},
	})
}
