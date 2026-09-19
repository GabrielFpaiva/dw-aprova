import type { RouteRegistrar } from '@shared/http/App'
import {
	AgendarVisita,
	CancelarVisita,
	ListarVisitas,
	ReagendarVisita,
	RegistrarDesfecho,
} from '@visita/usecases'

/**
 * Rotas que o Hub chama. Não há rota externa: nenhuma tela do app mostra visita hoje, e
 * rota sem consumidor é superfície que ninguém revisa.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/visitas', ListarVisitas)
	rota.post('/visitas', AgendarVisita, {
		status: 201,
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			INTERESSE_ENCERRADO: 409,
			INTERESSE_SEM_CONTATO: 409,
			VISITA_JA_AGENDADA: 409,
			VISITA_NO_PASSADO: 400,
		},
	})
	rota.patch('/visitas/:id', ReagendarVisita, {
		erros: {
			VISITA_NAO_ENCONTRADA: 404,
			TRANSICAO_DE_VISITA_INVALIDA: 409,
			VISITA_NO_PASSADO: 400,
		},
	})
	rota.post('/visitas/:id/cancelar', CancelarVisita, {
		erros: {
			VISITA_NAO_ENCONTRADA: 404,
			TRANSICAO_DE_VISITA_INVALIDA: 409,
		},
	})
	rota.post('/visitas/:id/desfecho', RegistrarDesfecho, {
		erros: {
			VISITA_NAO_ENCONTRADA: 404,
			TRANSICAO_DE_VISITA_INVALIDA: 409,
		},
	})
}
