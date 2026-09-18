export type DomainErrors = 'SOLICITACAO_JA_DECIDIDA' | 'SOLICITACAO_CORROMPIDA' | 'MOTIVO_OBRIGATORIO'

export type ApplicationErrors =
	| 'SOLICITACAO_NAO_ENCONTRADA'
	| 'SOLICITACAO_PENDENTE_EXISTE'
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'NEGOCIACAO_ENCERRADA'
	| 'TROCA_PELA_MESMA_UNIDADE'
	| 'UNIDADE_INDISPONIVEL'
	| 'UNIDADE_JA_EM_NEGOCIACAO'
	/**
	 * Depois de `CONTRATO_ASSINADO`, o contrato é de um imóvel específico — trocar vira
	 * cancelar e abrir outra negociação. Vale tanto na abertura quanto na aprovação, porque
	 * a etapa pode avançar entre as duas.
	 */
	| 'ETAPA_NAO_ADMITE_TROCA'
	/**
	 * O "Pedir ao admin" só é legítimo depois que o acesso de fato expirou: negociação
	 * aberta, ou encerrada há menos de `DIAS_DE_ACESSO_APOS_ENCERRAMENTO`, caem aqui — o
	 * mesmo código, porque as duas telas de erro (409) dizem a mesma coisa ao corretor.
	 */
	| 'NEGOCIACAO_NAO_ENCERRADA'
