import {
	LiberarPreAprovacaoRecusada,
	ListarPreAprovacoes,
	ObterPreAprovacao,
	RecusarPreAprovacao,
} from '@jornada/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** A pré-aprovação do app no Hub (task 29, frente 4). */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/pre-aprovacoes', ListarPreAprovacoes)
	rota.get('/pre-aprovacoes/:clienteId', ObterPreAprovacao, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
	rota.post('/pre-aprovacoes/:clienteId/recusa', RecusarPreAprovacao, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404, TRANSICAO_INVALIDA: 409 },
	})
	rota.post('/pre-aprovacoes/:clienteId/liberacao', LiberarPreAprovacaoRecusada, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404, TRANSICAO_INVALIDA: 409 },
	})
}
