import {
	AvisarDesistencia,
	CancelarNegociacao,
	ForcarEtapa,
	ManterVenda,
	SinalizarDocumentacaoAnexada,
	TrocarUnidade,
} from '@conducao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * As ações diretas do corretor sobre a negociação (fases 1A e 1D da spec
 * `2026-09-23-hub-sem-admin-design.md`). Moram sob `/negociacoes/:id`, ao lado das rotas de
 * `negociacao`, mas são registradas por este módulo: `negociacao/handlers` importar `conducao`
 * fecharia o ciclo `negociacao` → `conducao` → `financiamento` → `negociacao`.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes/:id/troca-de-unidade', TrocarUnidade, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_TROCA: 409,
			TROCA_COM_FINANCIAMENTO_VIVO: 409,
			TROCA_PELA_MESMA_UNIDADE: 409,
			UNIDADE_INDISPONIVEL: 409,
			NEGOCIACAO_SEM_UNIDADE: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
		},
	})
	rota.post('/negociacoes/:id/cancelamento', CancelarNegociacao, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_CANCELAMENTO: 409,
			PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO: 409,
			UNIDADE_INDISPONIVEL: 409,
			NEGOCIACAO_SEM_UNIDADE: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			TRANSICAO_DE_PROCESSO_INVALIDA: 409,
			MOTIVO_OBRIGATORIO: 422,
		},
	})
	rota.post('/negociacoes/:id/aviso-de-desistencia', AvisarDesistencia, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA: 409,
		},
	})
	// Task 35: o Gerente mantém a venda depois do aviso, com o que foi combinado.
	rota.post('/negociacoes/:id/manter-venda', ManterVenda, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			ETAPA_NAO_ADMITE_MANTER_VENDA: 409,
			SEM_AVISO_DE_DESISTENCIA: 409,
			AVISO_DE_DESISTENCIA_MUDOU: 409,
		},
	})
	rota.post('/negociacoes/:id/documentacao-anexada', SinalizarDocumentacaoAnexada, {
		status: 201,
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_SINALIZACAO: 409,
			DOCUMENTACAO_JA_SINALIZADA: 409,
			RENDA_NAO_DECLARADA: 409,
			DOCUMENTACAO_INCOMPLETA: 409,
			/**
			 * Nada muda e ninguém é avisado (decisão 7 do plano da 1D). A B08 mostra: "Nenhum
			 * correspondente está disponível agora. A documentação continua anexada e nada foi
			 * alterado. Tente de novo mais tarde ou avise o administrador."
			 */
			SEM_CORRESPONDENTE_DISPONIVEL: 409,
			PROCESSO_JA_ABERTO: 409,
			/** Sobem de `AbrirProcessoCaixa`: o mesmo status das rotas do financiamento (`ERROS_FINANCIAMENTO`). */
			TRANSICAO_DE_PROCESSO_INVALIDA: 422,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 422,
		},
	})
	/**
	 * O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12): o lead, a negociação ou o processo
	 * da Caixa, pela `entidade` do corpo. Fora de `/negociacoes/:id` porque serve às três.
	 */
	rota.post('/forcar-etapa', ForcarEtapa, {
		erros: {
			LEAD_NAO_ENCONTRADO: 404,
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			PROCESSO_NAO_ENCONTRADO: 404,
			NEGOCIACAO_ENCERRADA: 409,
			FORCAR_DE_ETAPA_ENCERRADA: 409,
			ETAPA_MUDOU: 409,
			ETAPA_DE_DESTINO_INVALIDA: 422,
			// o protocolo opcional do envio feito por fora (revisão da #441): o mesmo índice único do envio de sempre
			PROTOCOLO_JA_USADO: 409,
			PROTOCOLO_INVALIDO: 422,
			CREDITO_OBRIGATORIO: 422,
			ANALISE_DE_CREDITO_INVALIDA: 422,
			VOLTA_APAGARIA_VENDA: 409,
			VOLTA_APAGARIA_ANALISE_DE_CREDITO: 409,
			VOLTA_COM_PROCESSO_VIVO: 409,
			CORRECAO_EM_ABERTO: 409,
			PROCESSO_JA_ABERTO: 409,
			EMPREENDIMENTO_SEM_VALOR: 409,
			// o contrato pelo caminho de sempre (`AvancarEtapa.peloFinanciamento`): o VGV de valor 0, como na rota dele
			VENDA_INVALIDA: 422,
			UNIDADE_INDISPONIVEL: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			TRANSICAO_DE_PROCESSO_INVALIDA: 409,
		},
	})
}
