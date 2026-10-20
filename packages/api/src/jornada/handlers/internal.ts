import {
	ConferirDocumentoDaPreAprovacao,
	DevolverDocumentoDaPreAprovacao,
	LiberarPreAprovacaoRecusada,
	ListarPreAprovacoes,
	ObterPreAprovacao,
	RecusarPreAprovacao,
} from '@jornada/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** A pré-aprovação do app no Hub (task 29, frente 4). */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/pre-aprovacoes', ListarPreAprovacoes)
	rota.get('/pre-aprovacoes/:clienteId', ObterPreAprovacao, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
	rota.post('/pre-aprovacoes/:clienteId/recusa', RecusarPreAprovacao, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404, TRANSICAO_INVALIDA: 409 },
	})
	rota.post('/pre-aprovacoes/:clienteId/liberacao', LiberarPreAprovacaoRecusada, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404, TRANSICAO_INVALIDA: 409 },
	})
	/** A revisão do corretor: conferir só conta para a pré-aprovação; o correspondente aprova depois (#297). */
	const ERROS_DA_REVISAO = {
		DOCUMENTO_NAO_ENCONTRADO: 404,
		PRE_APROVACAO_NAO_ESTA_EM_ANALISE: 409,
		DOCUMENTO_FORA_DA_PRE_APROVACAO: 409,
		TRANSICAO_DE_DOCUMENTO_INVALIDA: 409,
		MOTIVO_DE_DEVOLUCAO_OBRIGATORIO: 422,
	}
	rota.post('/pre-aprovacoes/documentos/:id/conferencia', ConferirDocumentoDaPreAprovacao, {
		erros: ERROS_DA_REVISAO,
	})
	rota.post('/pre-aprovacoes/documentos/:id/devolucao', DevolverDocumentoDaPreAprovacao, {
		erros: ERROS_DA_REVISAO,
	})
}
