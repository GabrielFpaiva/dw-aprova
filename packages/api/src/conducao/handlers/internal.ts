import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from '@conducao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * As ações diretas do corretor sobre a negociação (fase 1A da spec
 * `2026-09-23-hub-sem-admin-design.md`). Moram sob `/negociacoes/:id`, ao lado das rotas de
 * `negociacao`, mas são registradas por este módulo: `negociacao/handlers` importar `conducao`
 * fecharia o ciclo `negociacao` → `conducao` → `financiamento` → `negociacao`.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes/:id/troca-de-unidade', TrocarUnidade, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_TROCA: 409,
			TROCA_COM_FINANCIAMENTO_VIVO: 409,
			PEDIDO_ANTIGO_PENDENTE: 409,
			TROCA_PELA_MESMA_UNIDADE: 409,
			UNIDADE_INDISPONIVEL: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
		},
	})
	rota.post('/negociacoes/:id/cancelamento', CancelarNegociacao, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_CANCELAMENTO: 409,
			PEDIDO_ANTIGO_PENDENTE: 409,
			PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO: 409,
			UNIDADE_INDISPONIVEL: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			TRANSICAO_DE_PROCESSO_INVALIDA: 409,
			MOTIVO_OBRIGATORIO: 422,
		},
	})
	rota.post('/negociacoes/:id/aviso-de-desistencia', AvisarDesistencia, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA: 409,
		},
	})
}
