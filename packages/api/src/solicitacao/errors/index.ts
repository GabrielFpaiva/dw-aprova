export type DomainErrors = 'SOLICITACAO_JA_DECIDIDA' | 'SOLICITACAO_CORROMPIDA' | 'MOTIVO_OBRIGATORIO'

export type ApplicationErrors =
	| 'SOLICITACAO_NAO_ENCONTRADA'
	| 'SOLICITACAO_PENDENTE_EXISTE'
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'NEGOCIACAO_ENCERRADA'
	| 'UNIDADE_INDISPONIVEL'
	/**
	 * O "Pedir ao admin" só é legítimo depois que o acesso de fato expirou: negociação
	 * aberta, ou encerrada com o prazo de acesso ainda correndo (`acesso_corretor_ate`), caem aqui — o
	 * mesmo código, porque as duas telas de erro (409) dizem a mesma coisa ao corretor.
	 */
	| 'NEGOCIACAO_NAO_ENCERRADA'
	/**
	 * Pedido antigo de cancelamento com processo vivo na Caixa. Aprovar deixaria a negociação
	 * cancelada e o processo na fila; encerrá-lo aqui travaria o processo depois da negociação, na
	 * ordem inversa do financiamento. O pedido se recusa, e o cancelamento segue pela ação direta,
	 * que encerra o processo.
	 */
	| 'CANCELAMENTO_COM_PROCESSO_VIVO'
