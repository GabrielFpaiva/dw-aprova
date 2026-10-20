import { ListarPreAprovacoes, ObterPreAprovacao } from '@jornada/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** A pré-aprovação do app no Hub (task 29, frente 4). */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/pre-aprovacoes', ListarPreAprovacoes)
	rota.get('/pre-aprovacoes/:clienteId', ObterPreAprovacao, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
}
