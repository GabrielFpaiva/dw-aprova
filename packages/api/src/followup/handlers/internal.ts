import { ListarFollowUps, RegistrarContatoDoFollowUp } from '@followup/usecases'
import type { RouteRegistrar } from '@shared/http/App'

const erros = {
	FOLLOW_UP_NAO_ENCONTRADO: 404,
	FOLLOW_UP_ENCERRADO: 409,
	FOLLOW_UP_RETOMADO: 409,
} as const

/** O follow-up mensal (task 71): a lista do corretor e do Gerente, e o contato registrado. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/follow-ups', ListarFollowUps)
	rota.post('/follow-ups/:id/contato', RegistrarContatoDoFollowUp, { erros })
}
