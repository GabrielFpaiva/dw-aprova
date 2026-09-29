import {
	AbrirLead,
	CadastrarLeadPeloHub,
	EncerrarSemPossibilidade,
	LiberarContinuacao,
	ListarLeads,
	RegistrarContato,
	TentarCreditoDoLead,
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
		erros: { CLIENTE_JA_CADASTRADO: 409, CLIENTE_FORA_DA_CARTEIRA: 409, SEM_CORRETOR_ATIVO: 409 },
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
	/** O "Tentar de novo" da B02 (task 18): a análise de crédito que ficou sem resposta. */
	rota.post('/leads/:id/credito', TentarCreditoDoLead, {
		erros: { ...NAO_ENCONTRADO, CONSULTA_NAO_PENDENTE: 409, BUREAU_NAO_CONFIGURADO: 409 },
	})
	rota.post('/leads/:id/encerramento', EncerrarSemPossibilidade, {
		erros: { ...NAO_ENCONTRADO, TRANSICAO_INVALIDA: 409 },
	})
}
