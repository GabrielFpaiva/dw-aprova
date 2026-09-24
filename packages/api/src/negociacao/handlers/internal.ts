import { AvancarEtapa, IniciarNegociacao, ListarNegociacoes, ObterNegociacao } from '@negociacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes', IniciarNegociacao, {
		status: 201,
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			INTERESSE_NAO_ESTA_PRONTO: 409,
			UNIDADE_INDISPONIVEL: 409,
			UNIDADE_JA_EM_NEGOCIACAO: 409,
			CLIENTE_JA_NEGOCIA: 409,
		},
	})
	rota.get('/negociacoes', ListarNegociacoes)
	rota.get('/negociacoes/:id', ObterNegociacao, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 },
	})
	rota.patch('/negociacoes/:id/etapa', AvancarEtapa, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			FINANCIAMENTO_SO_PELA_SINALIZACAO: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
		},
	})
}
