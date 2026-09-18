import type { RouteRegistrar } from '@shared/http/App'
import {
	AbrirSolicitacao,
	AprovarSolicitacao,
	CancelarSolicitacao,
	ListarSolicitacoes,
	RecusarSolicitacao,
} from '@solicitacao/usecases'

/** Rotas que o Hub chama. Não há rota externa: o cliente não pede troca nem cancelamento. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes/:negociacaoId/solicitacoes', AbrirSolicitacao, {
		status: 201,
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			/** O ramo de `LIBERACAO_DE_ACESSO`: negociação aberta, ou ainda dentro do prazo. */
			NEGOCIACAO_NAO_ENCERRADA: 409,
			SOLICITACAO_PENDENTE_EXISTE: 409,
			TROCA_PELA_MESMA_UNIDADE: 409,
			ETAPA_NAO_ADMITE_TROCA: 409,
			UNIDADE_INDISPONIVEL: 409,
			UNIDADE_JA_EM_NEGOCIACAO: 409,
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
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
		},
	})
	rota.post('/solicitacoes/:id/recusar', RecusarSolicitacao, {
		erros: {
			SOLICITACAO_NAO_ENCONTRADA: 404,
			SOLICITACAO_JA_DECIDIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			MOTIVO_OBRIGATORIO: 422,
		},
	})
	rota.post('/solicitacoes/:id/cancelar', CancelarSolicitacao, {
		erros: {
			SOLICITACAO_NAO_ENCONTRADA: 404,
			SOLICITACAO_JA_DECIDIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
		},
	})
}
