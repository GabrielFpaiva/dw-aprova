export type DomainErrors = 'TRANSICAO_DE_NEGOCIACAO_INVALIDA' | 'NEGOCIACAO_CORROMPIDA' | 'MOTIVO_OBRIGATORIO'

export type ApplicationErrors =
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'UNIDADE_JA_EM_NEGOCIACAO'
	| 'UNIDADE_INDISPONIVEL'
	| 'CLIENTE_JA_NEGOCIA'
	| 'INTERESSE_NAO_ENCONTRADO'
	| 'INTERESSE_NAO_ESTA_PRONTO'
	/**
	 * Depois de `CONTRATO_ASSINADO`, o contrato é de um imóvel específico — trocar vira
	 * cancelar e abrir outra negociação. Cobrada na troca direta e na aprovação de pedido antigo.
	 */
	| 'ETAPA_NAO_ADMITE_TROCA'
