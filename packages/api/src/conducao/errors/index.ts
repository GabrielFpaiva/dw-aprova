export type ApplicationErrors =
	| 'NEGOCIACAO_ENCERRADA'
	/** O "Avançar para…" da gerente (21/12): o destino não está na linha da entidade, ou é a etapa atual. */
	| 'ETAPA_DE_DESTINO_INVALIDA'
	/** O forçar não sai de estado encerrado (cancelado, entregue, em conformidade, crédito não aprovado). */
	| 'FORCAR_DE_ETAPA_ENCERRADA'
	/**
	 * A etapa gravada não é a que a tela mostrou (revisão da #441): com a tela velha, o "Avançar para…" virava volta e
	 * apagava o aceite, o formulário e o envio. A conferência é feita depois da trava; `details.atual` diz a de agora.
	 */
	| 'ETAPA_MUDOU'
	/** Voltar do contrato apagaria a venda congelada (VGV, comissão, vendedor): fica de fora. */
	| 'VOLTA_APAGARIA_VENDA'
	/** A negociação só volta ao início sem processo vivo na Caixa. */
	| 'VOLTA_COM_PROCESSO_VIVO'
	| 'UNIDADE_INDISPONIVEL'
	| 'TROCA_PELA_MESMA_UNIDADE'
	/** O corretor cancela em `INICIADA` e `FINANCIAMENTO_EM_ANDAMENTO`; o Gerente, só em `CONTRATO_ASSINADO`. */
	| 'ETAPA_NAO_ADMITE_CANCELAMENTO'
	/** O aviso existe só depois do contrato assinado; antes disso o corretor cancela ele mesmo. */
	| 'ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA'
	/** Manter a venda é a resposta ao aviso, que só existe em `CONTRATO_ASSINADO` (task 35). */
	| 'ETAPA_NAO_ADMITE_MANTER_VENDA'
	/** Sem aviso de desistência pendente (nenhum, ou o último já foi mantido): não há o que manter (task 35). */
	| 'SEM_AVISO_DE_DESISTENCIA'
	/** O aviso pendente não é o que a A06 mostrou: o corretor avisou de novo com o diálogo aberto (review da #250). */
	| 'AVISO_DE_DESISTENCIA_MUDOU'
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
