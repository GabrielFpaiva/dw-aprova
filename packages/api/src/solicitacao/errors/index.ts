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
	 * Processo da Caixa vivo prende a negociação ao apartamento dele: protocolo, simulação e
	 * contrato emitido são daquele imóvel, e o índice único do processo vivo ainda impediria
	 * abrir um limpo para o novo. A saída é a recusa da Caixa ou o cancelamento da venda.
	 */
	| 'TROCA_COM_FINANCIAMENTO_VIVO'
	/**
	 * O "Pedir ao admin" só é legítimo depois que o acesso de fato expirou: negociação
	 * aberta, ou encerrada com o prazo de acesso ainda correndo (`acesso_corretor_ate`), caem aqui — o
	 * mesmo código, porque as duas telas de erro (409) dizem a mesma coisa ao corretor.
	 */
	| 'NEGOCIACAO_NAO_ENCERRADA'
