export type DomainErrors = 'TRANSICAO_DE_INTERESSE_INVALIDA' | 'INTERESSE_CORROMPIDO'

export type ApplicationErrors =
	| 'INTERESSE_NAO_ENCONTRADO'
	| 'INTERESSE_JA_REGISTRADO'
	| 'INTERESSE_NAO_ESTA_PRONTO'
	/** A etapa que quem pediu viu não é mais a do interesse: outra aba, ou outro clique, chegou antes. */
	| 'INTERESSE_MUDOU_DE_ETAPA'
	| 'UNIDADE_INDISPONIVEL'
