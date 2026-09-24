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
	/**
	 * `JORNADA_NAO_ENCONTRADA` é 409, e não 404: o recurso pedido — o lead — existe, e quem
	 * chamou não errou nada. O que conflita é o estado do servidor, um cliente com lead e sem
	 * jornada. Nada foi gravado; a chamada vale a pena de novo depois que o dado for corrigido.
	 */
	rota.post('/leads/:id/liberacao', LiberarContinuacao, {
		erros: {
			...NAO_ENCONTRADO,
			MOTIVO_OBRIGATORIO: 422,
			TRANSICAO_INVALIDA: 409,
			JORNADA_NAO_ENCONTRADA: 409,
			/** Cliente em `CPF_INFORMADO` cuja consulta ainda não esgotou: a reconsulta pode responder. */
			JORNADA_NAO_BLOQUEADA: 409,
		},
	})
	rota.post('/leads/:id/encerramento', EncerrarSemPossibilidade, {
		erros: { ...NAO_ENCONTRADO, TRANSICAO_INVALIDA: 409 },
	})
}
