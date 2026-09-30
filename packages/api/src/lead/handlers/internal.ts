import {
	AbrirLead,
	CadastrarLeadPeloHub,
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
		erros: {
			CLIENTE_NAO_ENCONTRADO: 404,
			JORNADA_NAO_BLOQUEADA: 409,
			LEAD_JA_ABERTO: 409,
			CLIENTE_EM_NEGOCIACAO: 409,
		},
	})
	/**
	 * O "Novo lead" da B01: cliente do Hub e lead numa escrita só. O CPF repetido responde como o
	 * `POST /clientes`: `CLIENTE_JA_CADASTRADO` leva o `clienteId`; `CLIENTE_FORA_DA_CARTEIRA`, nada.
	 */
	rota.post('/leads/cadastro', CadastrarLeadPeloHub, {
		status: 201,
		erros: { CLIENTE_JA_CADASTRADO: 409, CLIENTE_FORA_DA_CARTEIRA: 409 },
	})
	rota.patch('/leads/:id/contato', RegistrarContato, {
		erros: { ...NAO_ENCONTRADO, TRANSICAO_INVALIDA: 409, LIBERACAO_EXIGE_MOTIVO: 422 },
	})
	/**
	 * `NADA_A_LIBERAR` é 409, e não 404: o recurso pedido — o lead — existe. O que conflita é o estado:
	 * o cliente não tem jornada a destravar (review da #183), e a B02 nem oferece o botão. Nada é gravado.
	 */
	rota.post('/leads/:id/liberacao', LiberarContinuacao, {
		erros: {
			...NAO_ENCONTRADO,
			MOTIVO_OBRIGATORIO: 422,
			TRANSICAO_INVALIDA: 409,
			NADA_A_LIBERAR: 409,
		},
	})
	rota.post('/leads/:id/encerramento', EncerrarSemPossibilidade, {
		erros: { ...NAO_ENCONTRADO, TRANSICAO_INVALIDA: 409 },
	})
}
