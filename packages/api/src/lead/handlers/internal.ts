import {
	AbrirLead,
	AceitarLead,
	CadastrarLeadPeloHub,
	DefinirPausaNaDistribuicao,
	DelegarTriagem,
	EncerrarSemPossibilidade,
	EnviarLead,
	LerLeadAberto,
	LiberarContinuacao,
	ListarLeads,
	RecusarLead,
	RegistrarContato,
	RetomarTriagem,
	TriarLead,
	VerDistribuicao,
	VincularLeadAoCliente,
} from '@lead/usecases'
import type { RouteRegistrar } from '@shared/http/App'

const NAO_ENCONTRADO = { LEAD_NAO_ENCONTRADO: 404 }

/**
 * Rotas que o Hub chama. Moram no mesmo app e na mesma porta das rotas do app do cliente —
 * o que separa as duas coisas é o `papeis` de cada usecase, não a rede.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/leads', ListarLeads)
	/**
	 * A folha do lead aberto (130.3): de onde veio, o que a Duda apurou, o caminho e a conversa. Só a gerente e o
	 * corretor responsável; os outros recebem 404, como a carteira alheia.
	 */
	rota.get('/leads/:id/aberto', LerLeadAberto, { erros: NAO_ENCONTRADO })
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
		erros: { CLIENTE_JA_CADASTRADO: 409, CLIENTE_FORA_DA_CARTEIRA: 409, TELEFONE_DE_OUTRO_LEAD: 409 },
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
	/**
	 * O envio do lead a um corretor, com aceite em 5 minutos (task 63). As recusas por estado são 409: o
	 * recurso existe, a situação é que mudou (outro envio vivo, o lead fora da fila, o prazo que passou).
	 */
	rota.post('/leads/:id/envios', EnviarLead, {
		status: 201,
		erros: {
			...NAO_ENCONTRADO,
			CORRETOR_INVALIDO: 422,
			LEAD_FORA_DA_FILA: 409,
			JA_E_O_RESPONSAVEL: 409,
			ENVIO_EM_ANDAMENTO: 409,
			RESPONSAVEL_MUDOU: 409,
		},
	})
	const RESPOSTA_AO_ENVIO = {
		ENVIO_NAO_ENCONTRADO: 404,
		ENVIO_EXPIRADO: 409,
		ENVIO_JA_RESPONDIDO: 409,
		ENVIO_RETIRADO: 409,
	}
	rota.post('/leads/envios/:id/aceite', AceitarLead, {
		erros: { ...RESPOSTA_AO_ENVIO, LEAD_FORA_DA_FILA: 409 },
	})
	rota.post('/leads/envios/:id/recusa', RecusarLead, { erros: RESPOSTA_AO_ENVIO })
	/**
	 * A triagem (task 62): o Gerente tria qualquer lead e delega a um correspondente, que tria o delegado a
	 * ele. O correspondente com lead que não é dele recebe 404, como a carteira alheia. `TRIAGEM_NAO_DELEGADA`
	 * é a A02 velha pedindo "Retomar" do que já voltou: 409, nada gravado. `LEAD_FORA_DA_FILA` é a A02 (ou a
	 * C01) velha delegando (ou triando) o lead que saiu da fila: 409, nada gravado. Retomar vale fora dela.
	 */
	rota.put('/leads/:id/triagem', TriarLead, {
		erros: { ...NAO_ENCONTRADO, DESCRICAO_OBRIGATORIA: 422, LEAD_FORA_DA_FILA: 409 },
	})
	rota.put('/leads/:id/triagem/delegacao', DelegarTriagem, {
		erros: { ...NAO_ENCONTRADO, CORRESPONDENTE_INVALIDO: 422, LEAD_FORA_DA_FILA: 409 },
	})
	/**
	 * O vínculo do lead da captura ao cliente do CPF (task 75), pelo Gerente. As recusas por estado são 409 e a
	 * A02 as trata como linha velha (relê): o lead já vinculado, fora da fila, com envio aguardando, o
	 * responsável que mudou; `CLIENTE_DE_OUTRO_CORRETOR` fica no diálogo, com o que fazer.
	 */
	rota.post('/leads/:id/vinculo', VincularLeadAoCliente, {
		erros: {
			...NAO_ENCONTRADO,
			CLIENTE_NAO_ENCONTRADO: 404,
			LEAD_JA_VINCULADO: 409,
			LEAD_FORA_DA_FILA: 409,
			ENVIO_EM_ANDAMENTO: 409,
			RESPONSAVEL_MUDOU: 409,
			CLIENTE_DE_OUTRO_CORRETOR: 409,
			CLIENTE_FORA_DA_CARTEIRA: 409,
		},
	})
	rota.delete('/leads/:id/triagem/delegacao', RetomarTriagem, {
		erros: { ...NAO_ENCONTRADO, TRIAGEM_NAO_DELEGADA: 409 },
	})
	/**
	 * A distribuição automática dos leads (refeita em 21/12): o corretor vê a própria situação e se pausa ou volta (o selo
	 * da barra); a gerente vê a equipe e as regras, e pausa ou volta corretores, um ou vários. Ligar e desligar não tem
	 * rota: é a trava de lançamento, da equipe técnica.
	 */
	rota.get('/distribuicao', VerDistribuicao)
	rota.put('/distribuicao/pausa', DefinirPausaNaDistribuicao, { erros: { PESSOA_FORA_DO_RODIZIO: 422 } })
}
