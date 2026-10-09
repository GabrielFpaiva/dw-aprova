import {
	AvancarInteresse,
	EncerrarInteresse,
	ListarInteresses,
	RegistrarInteresseDoCorretor,
} from '@interesse/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/interesses', ListarInteresses)
	/** O `POST /interesses` é a porta do app; o do corretor fala por um cliente da carteira. */
	rota.post('/clientes/:clienteId/interesses', RegistrarInteresseDoCorretor, {
		status: 201,
		erros: {
			CLIENTE_NAO_ENCONTRADO: 404,
			UNIDADE_INDISPONIVEL: 409,
			EMPREENDIMENTO_INDISPONIVEL: 409,
			INTERESSE_JA_REGISTRADO: 409,
		},
	})
	rota.patch('/interesses/:id/etapa', AvancarInteresse, {
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_INTERESSE_INVALIDA: 409,
			INTERESSE_MUDOU_DE_ETAPA: 409,
		},
	})
	rota.post('/interesses/:id/encerrar', EncerrarInteresse, {
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_INTERESSE_INVALIDA: 409,
		},
	})
}
