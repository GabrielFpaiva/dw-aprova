export type DomainErrors =
	| 'TRANSICAO_DE_INTERESSE_INVALIDA'
	| 'INTERESSE_CORROMPIDO'
	/** Task 93: sem unidade, o interesse nasce com a preferência de andar. */
	| 'PREFERENCIA_DE_ANDAR_OBRIGATORIA'

export type ApplicationErrors =
	| 'INTERESSE_NAO_ENCONTRADO'
	| 'INTERESSE_JA_REGISTRADO'
	| 'INTERESSE_NAO_ESTA_PRONTO'
	/** A etapa que quem pediu viu não é mais a do interesse: outra aba, ou outro clique, chegou antes. */
	| 'INTERESSE_MUDOU_DE_ETAPA'
	| 'UNIDADE_INDISPONIVEL'
	/** Task 93: o empreendimento pedido não existe ou não está publicado. */
	| 'EMPREENDIMENTO_INDISPONIVEL'
