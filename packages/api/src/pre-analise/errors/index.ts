export type DomainErrors = 'TRANSICAO_INVALIDA' | 'PRE_ANALISE_CORROMPIDA'

/** A atribuição do Gerente (E-3b, `AtribuirPreAnalise`). As três recusas de estado são 409: a B16 estava velha, relê. */
export type ApplicationErrors =
	| 'PRE_ANALISE_NAO_ENCONTRADA'
	/** A pré-análise já tem correspondente: outro Gerente atribuiu antes, ou uma reavaliação achou alguém. */
	| 'PRE_ANALISE_JA_ATRIBUIDA'
	/** A pré-análise encerrou (o documento foi decidido, a negociação ou o processo chegou). Encerrada vence o dono. */
	| 'PRE_ANALISE_ENCERRADA'
	/** O destino não existe, está inativo ou não é correspondente. Indisponível serve: é escolha do Gerente. */
	| 'CORRESPONDENTE_INVALIDO'
