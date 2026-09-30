import {
	EncerrarFinanceiro,
	ObterFinanceiro,
	RegistrarNotaEmitida,
	RegistrarPagamento,
	RegistrarPagamentoDaPrefeitura,
} from '@financeiro/usecases'
import type { RouteRegistrar } from '@shared/http/App'

const erros = {
	FINANCEIRO_NAO_ENCONTRADO: 404,
	TRANSICAO_DE_FINANCEIRO_INVALIDA: 409,
	NEGOCIACAO_ENCERRADA: 409,
	FINANCEIRO_INVALIDO: 400,
} as const

/**
 * O pós-conformidade da negociação (task 68). As telas vêm na task 69; a rota parte da negociação,
 * como a B08, a C02 e a D05 que vão mostrá-lo.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/negociacoes/:id/financeiro', ObterFinanceiro, { erros })
	rota.post('/negociacoes/:id/financeiro/prefeitura', RegistrarPagamentoDaPrefeitura, { erros })
	rota.post('/negociacoes/:id/financeiro/nota', RegistrarNotaEmitida, { erros })
	rota.post('/negociacoes/:id/financeiro/pagamento', RegistrarPagamento, { erros })
	rota.post('/negociacoes/:id/financeiro/encerramento', EncerrarFinanceiro, { erros })
}
