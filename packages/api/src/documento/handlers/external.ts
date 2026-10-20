import {
	ConfirmarDocumentoDoOnboarding,
	ConfirmarEnvioDaLeva,
	EnviarDocumentoDoOnboarding,
	IniciarEnvioDaLeva,
	ListarMeusDocumentos,
} from '@documento/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'

/** Rotas que o app do cliente chama. Fechadas enquanto não há app (`portaDoApp`, task 52). */
export const rotasExternas: RouteRegistrar = rota => {
	/**
	 * `/documentos/onboarding`, e não `/documentos` como `handlers/internal.ts` já usa para
	 * `IniciarAnexo`: caminho deliberadamente distinto do Hub, não reordenação.
	 *
	 * As duas rotas moram no mesmo `Hono` (`src/index.ts` registra `rotasExternas` e
	 * `rotasInternas` no mesmo app, sem prefixo). Testado empiricamente: quando dois
	 * `app.post()` registram o mesmo método e caminho exatos, o Hono dá controle exclusivo ao
	 * primeiro handler registrado — o segundo nunca é alcançado, porque `Router.ts` responde
	 * direto, sem `next()`, e não há fallthrough. Se este POST disputasse `/documentos` com o
	 * Hub, a ordem de registro em `src/index.ts` decidiria para sempre qual dos dois usecases
	 * responde — e o outro pararia de funcionar em silêncio, sem teste nenhum acusando.
	 *
	 * Por isso um caminho próprio, o mesmo padrão de `/negociacao` (singular, externo) vs.
	 * `/negociacoes` (interno) e de `/empreendimentos` vs. `/empreendimentos-admin`. Não
	 * "arrume" isto voltando as duas para `/documentos`.
	 */
	rota.post('/documentos/onboarding', EnviarDocumentoDoOnboarding, {
		status: 201,
		middlewares: [portaDoApp],
		erros: {
			JORNADA_NAO_ENCONTRADA: 404,
			TIPO_RENDA_NAO_ESCOLHIDO: 409,
			TRANSICAO_INVALIDA: 409,
			TIPO_NAO_EXIGIDO: 409,
			ARQUIVO_ACIMA_DO_LIMITE: 422,
		},
	})
	rota.post('/documentos/onboarding/:id/confirmar', ConfirmarDocumentoDoOnboarding, {
		middlewares: [portaDoApp],
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			JORNADA_NAO_ENCONTRADA: 404,
			DOCUMENTO_NAO_ENVIADO: 409,
			ARQUIVO_DO_DOCUMENTO_INVALIDO: 422,
			TIPO_RENDA_NAO_ESCOLHIDO: 409,
			TRANSICAO_INVALIDA: 409,
		},
	})

	/**
	 * `/meus-documentos`, e não `/documentos/meus`: o Hub tem `GET /documentos/:id`, e os dois disputariam o caminho
	 * (o comentário de cima explica por que isso quebra em silêncio). Leitura, sem `portaDoApp`, como `/negociacao`.
	 */
	rota.get('/meus-documentos', ListarMeusDocumentos, { erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 } })
	rota.post('/meus-documentos', IniciarEnvioDaLeva, {
		status: 201,
		middlewares: [portaDoApp],
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			TIPO_NAO_EXIGIDO: 409,
			ENVIO_PELO_CORRETOR: 409,
			DOCUMENTO_JA_ANEXADO: 409,
			ARQUIVO_ACIMA_DO_LIMITE: 422,
		},
	})
	rota.post('/meus-documentos/:id/confirmar', ConfirmarEnvioDaLeva, {
		middlewares: [portaDoApp],
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			DOCUMENTO_NAO_ENVIADO: 409,
			ENVIO_ABANDONADO: 409,
			ARQUIVO_DO_DOCUMENTO_INVALIDO: 422,
		},
	})
}
