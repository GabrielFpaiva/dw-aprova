export type DomainErrors =
	/** A etapa pedida não é a próxima: o caminho não volta nem pula. */
	| 'TRANSICAO_DE_FINANCEIRO_INVALIDA'
	/** Data, valor ou número fora da regra. */
	| 'FINANCEIRO_INVALIDO'
	| 'FINANCEIRO_CORROMPIDO'

export type ApplicationErrors =
	/** Sem registro financeiro para a negociação, ou fora do alcance de quem pediu. */
	| 'FINANCEIRO_NAO_ENCONTRADO'
	/** A negociação foi cancelada depois da conformidade: o financeiro dela não anda mais. */
	| 'NEGOCIACAO_ENCERRADA'
