import {
	AbrirLead,
	EncerrarSemPossibilidade,
	LiberarContinuacao,
	ListarLeads,
	RegistrarContato,
} from '@lead/usecases'
import type { RouteRegistrar } from '@shared/http/App'

const NAO_ENCONTRADO = { LEAD_NAO_ENCONTRADO: 404 }

/** Rotas que o Hub chama. Nenhuma delas existe para o app do cliente. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/leads', ListarLeads)
	rota.post('/leads', AbrirLead, {
		status: 201,
		erros: { CLIENTE_NAO_ENCONTRADO: 404, JORNADA_NAO_BLOQUEADA: 409, LEAD_JA_ABERTO: 409 },
	})
	rota.patch('/leads/:id/contato', RegistrarContato, {
		erros: { ...NAO_ENCONTRADO, TRANSICAO_INVALIDA: 409, LIBERACAO_EXIGE_MOTIVO: 422 },
	})
	rota.post('/leads/:id/liberacao', LiberarContinuacao, {
		erros: { ...NAO_ENCONTRADO, MOTIVO_OBRIGATORIO: 422, TRANSICAO_INVALIDA: 409 },
	})
	rota.post('/leads/:id/encerramento', EncerrarSemPossibilidade, {
		erros: { ...NAO_ENCONTRADO, TRANSICAO_INVALIDA: 409 },
	})
}
