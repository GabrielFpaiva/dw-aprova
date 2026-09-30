export type ApplicationErrors =
	| 'NEGOCIACAO_ENCERRADA'
	| 'UNIDADE_INDISPONIVEL'
	| 'TROCA_PELA_MESMA_UNIDADE'
	/** O corretor cancela em `INICIADA` e `FINANCIAMENTO_EM_ANDAMENTO`; o Gerente, só em `CONTRATO_ASSINADO`. */
	| 'ETAPA_NAO_ADMITE_CANCELAMENTO'
	/** O aviso existe só depois do contrato assinado; antes disso o corretor cancela ele mesmo. */
	| 'ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA'
	/**
	 * Um processo nasceu na Caixa entre a leitura e a trava da negociação. Travá-lo agora
	 * inverteria a ordem das travas do financiamento; a resposta é 409, e a nova tentativa o
	 * encontra e o encerra.
	 */
	| 'PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO'
	/** A sinalização vale em `INICIADA` e `FINANCIAMENTO_EM_ANDAMENTO`; depois do contrato não há leva a entregar. */
	| 'ETAPA_NAO_ADMITE_SINALIZACAO'
	/** Já existe processo vivo na Caixa para a negociação: a leva foi entregue. */
	| 'DOCUMENTACAO_JA_SINALIZADA'
	/**
	 * Falta documento da primeira leva (`exigencias('PRIMEIRA', renda)`); `details.faltam` diz quais e
	 * quantos, como `{ tipo, faltam }[]`.
	 */
	| 'DOCUMENTACAO_INCOMPLETA'
	/** O cliente não declarou renda, e a primeira leva depende dela (contracheque ou não). */
	| 'RENDA_NAO_DECLARADA'
