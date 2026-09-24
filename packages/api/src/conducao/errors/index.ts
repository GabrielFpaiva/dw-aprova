export type ApplicationErrors =
	| 'NEGOCIACAO_ENCERRADA'
	| 'UNIDADE_INDISPONIVEL'
	| 'TROCA_PELA_MESMA_UNIDADE'
	/**
	 * Pedido de troca ou cancelamento aberto antes da fase 1A, ainda esperando o admin na mesma
	 * negociação. Agir por cima dele deixaria o admin aprovar depois e desfazer a escolha do
	 * corretor, ou mover a unidade já trocada.
	 */
	| 'PEDIDO_ANTIGO_PENDENTE'
	/** O corretor cancela em `INICIADA` e `FINANCIAMENTO_EM_ANDAMENTO`; o Dono, só em `CONTRATO_ASSINADO`. */
	| 'ETAPA_NAO_ADMITE_CANCELAMENTO'
	/** O aviso existe só depois do contrato assinado; antes disso o corretor cancela ele mesmo. */
	| 'ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA'
	/**
	 * Um processo nasceu na Caixa entre a leitura e a trava da negociação. Travá-lo agora
	 * inverteria a ordem das travas do financiamento; a resposta é 409, e a nova tentativa o
	 * encontra e o encerra.
	 */
	| 'PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO'
