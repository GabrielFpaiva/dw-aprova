export type DomainErrors =
	| 'TRANSICAO_DE_NEGOCIACAO_INVALIDA'
	/** O "Voltar para…" da gerente (21/12) só volta do financiamento ao início. */
	| 'ETAPA_DE_DESTINO_INVALIDA'
	| 'NEGOCIACAO_CORROMPIDA'
	| 'MOTIVO_OBRIGATORIO'
	/** O VGV ou o percentual da comissão fora do formato na assinatura do contrato (task 70). */
	| 'VENDA_INVALIDA'
	/** Task 93: a negociação sem unidade (a nova) não troca de unidade. */
	| 'NEGOCIACAO_SEM_UNIDADE'

export type ApplicationErrors =
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'UNIDADE_JA_EM_NEGOCIACAO'
	| 'UNIDADE_INDISPONIVEL'
	/** Task 93: a venda sem unidade tira o VGV do valor do empreendimento, e ele não foi informado. */
	| 'EMPREENDIMENTO_SEM_VALOR'
	/** Task 93: o prédio do interesse sem unidade saiu de venda depois do interesse (review da #223). */
	| 'EMPREENDIMENTO_INDISPONIVEL'
	| 'CLIENTE_JA_NEGOCIA'
	| 'INTERESSE_NAO_ENCONTRADO'
	| 'INTERESSE_NAO_ESTA_PRONTO'
	/**
	 * O "Iniciar negociação" da B16 (106.4) abre pelo único interesse vivo que a B16 leu, e ele não é mais o único
	 * vivo, ou mudou de empreendimento ou de andar, em outra aba (review da #332).
	 */
	| 'INTERESSE_MUDOU'
	/** O lead do cliente ainda não foi liberado, ou a jornada foi bloqueada: ver `exigirCreditoLiberado`. */
	| 'CREDITO_NAO_LIBERADO'
	/**
	 * Depois de `CONTRATO_ASSINADO`, o contrato é de um imóvel específico — trocar vira
	 * cancelar e abrir outra negociação. Cobrada na troca direta e na aprovação de pedido antigo.
	 */
	| 'ETAPA_NAO_ADMITE_TROCA'
	/**
	 * Fase 1D: o passo comercial não leva `INICIADA → FINANCIAMENTO_EM_ANDAMENTO`. Quem leva é a
	 * sinalização "documentação anexada" (`conducao/usecases/SinalizarDocumentacaoAnexada`), que
	 * atribui o correspondente e abre o processo na Caixa. Sem ela, a negociação chegaria ao
	 * financiamento sem processo e sem ninguém para trabalhá-lo.
	 */
	| 'FINANCIAMENTO_SO_PELA_SINALIZACAO'
