import {
	AbrirLead,
	EncerrarSemPossibilidade,
	LiberarContinuacao,
	ListarLeads,
	RegistrarContato,
} from '@lead/usecases'
import type { RouteRegistrar } from '@shared/http/App'

const NAO_ENCONTRADO = { LEAD_NAO_ENCONTRADO: 404 }

/**
 * Rotas que o Hub chama. Moram no mesmo app e na mesma porta das rotas do app do cliente —
 * o que separa as duas coisas é o `papeis` de cada usecase, não a rede.
 */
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
