import type { RouteRegistrar } from '@shared/http/App'
import {
	AbrirSolicitacao,
	AprovarSolicitacao,
	CancelarSolicitacao,
	ListarSolicitacoes,
	RecusarSolicitacao,
} from '@solicitacao/usecases'

/**
 * Rotas que o Hub chama. Abrir só abre liberação de acesso desde a fase 1A; aprovar, recusar e
 * cancelar continuam decidindo os pedidos antigos de troca e cancelamento até a fase 2.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes/:negociacaoId/solicitacoes', AbrirSolicitacao, {
		status: 201,
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			/** Negociação aberta, ou ainda dentro do prazo de acesso. */
			NEGOCIACAO_NAO_ENCERRADA: 409,
			SOLICITACAO_PENDENTE_EXISTE: 409,
			MOTIVO_OBRIGATORIO: 422,
		},
	})
	rota.get('/solicitacoes', ListarSolicitacoes)
	rota.post('/solicitacoes/:id/aprovar', AprovarSolicitacao, {
		erros: {
			SOLICITACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			SOLICITACAO_JA_DECIDIDA: 409,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_TROCA: 409,
			TROCA_COM_FINANCIAMENTO_VIVO: 409,
			CANCELAMENTO_COM_PROCESSO_VIVO: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
			NEGOCIACAO_SEM_UNIDADE: 409,
		},
	})
	rota.post('/solicitacoes/:id/recusar', RecusarSolicitacao, {
		erros: {
			SOLICITACAO_NAO_ENCONTRADA: 404,
			SOLICITACAO_JA_DECIDIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
			NEGOCIACAO_SEM_UNIDADE: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			MOTIVO_OBRIGATORIO: 422,
		},
	})
	rota.post('/solicitacoes/:id/cancelar', CancelarSolicitacao, {
		erros: {
			SOLICITACAO_NAO_ENCONTRADA: 404,
			SOLICITACAO_JA_DECIDIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
			NEGOCIACAO_SEM_UNIDADE: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
		},
	})
}
