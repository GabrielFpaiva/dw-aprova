import {
	AbrirNegociacaoDireta,
	AvancarEtapa,
	IniciarNegociacao,
	ListarNegociacoes,
	ObterNegociacao,
} from '@negociacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes', IniciarNegociacao, {
		status: 201,
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			INTERESSE_NAO_ESTA_PRONTO: 409,
			UNIDADE_INDISPONIVEL: 409,
			EMPREENDIMENTO_SEM_VALOR: 409,
			EMPREENDIMENTO_INDISPONIVEL: 409,
			UNIDADE_JA_EM_NEGOCIACAO: 409,
			CLIENTE_JA_NEGOCIA: 409,
			/** A B07 velha, ou quem chama direto, com o crédito pendente ou lead vivo (review da #151). */
			CREDITO_NAO_LIBERADO: 409,
		},
	})
	/** B16: o corretor escolhe a unidade e a negociação abre num passo (28/09). */
	rota.post('/negociacoes/direta', AbrirNegociacaoDireta, {
		status: 201,
		erros: {
			CLIENTE_NAO_ENCONTRADO: 404,
			INTERESSE_NAO_ENCONTRADO: 404,
			INTERESSE_JA_REGISTRADO: 409,
			UNIDADE_INDISPONIVEL: 409,
			EMPREENDIMENTO_SEM_VALOR: 409,
			EMPREENDIMENTO_INDISPONIVEL: 409,
			UNIDADE_JA_EM_NEGOCIACAO: 409,
			CLIENTE_JA_NEGOCIA: 409,
			CREDITO_NAO_LIBERADO: 409,
			VISITA_AGENDADA_EM_ABERTO: 409,
			/** A B16 abriu pelo único interesse vivo, e outra aba mexeu nos interesses depois da leitura (review da #332). */
			INTERESSE_MUDOU: 409,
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
			EMPREENDIMENTO_SEM_VALOR: 409,
			EMPREENDIMENTO_INDISPONIVEL: 409,
		},
	})
}
