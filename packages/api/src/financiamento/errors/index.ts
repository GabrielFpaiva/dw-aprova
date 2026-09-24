export type DomainErrors =
	| 'TRANSICAO_DE_PROCESSO_INVALIDA'
	| 'PROCESSO_CORROMPIDO'
	| 'SIMULACAO_INVALIDA'
	| 'RETORNO_NAO_ADMITE_RESOLUCAO'
export type ApplicationErrors =
	/** O arquivo não é o PDF do simulador da Caixa: sem o título, ou com texto em mais de uma página. */
	| 'PDF_NAO_RECONHECIDO'
	| 'PROCESSO_NAO_ENCONTRADO'
	| 'PROCESSO_JA_ABERTO'
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'NEGOCIACAO_ENCERRADA'
	| 'PROTOCOLO_JA_USADO'
	| 'RETORNO_NAO_ENCONTRADO'
	| 'PENDENCIA_JA_RESOLVIDA'
	/**
	 * Processo da Caixa vivo prende a negociação ao apartamento dele: protocolo, simulação e
	 * contrato emitido são daquele imóvel, e o índice único do processo vivo ainda impediria
	 * abrir um limpo para o novo. A saída é a recusa da Caixa ou o cancelamento da venda.
	 */
	| 'TROCA_COM_FINANCIAMENTO_VIVO'
	/**
	 * Processo vivo sem correspondente não aparece em fila nenhuma: toda leitura dele parte de
	 * `negociacao.correspondente_id`. Quem atribui é a sinalização "documentação anexada" (fase 1D).
	 */
	| 'NEGOCIACAO_SEM_CORRESPONDENTE'
	/**
	 * O corretor abre o processo só pela sinalização "documentação anexada", que confere a leva,
	 * atribui o correspondente e o avisa. A abertura direta pularia os três (review interna de
	 * 24/09); ela fica para o correspondente.
	 */
	| 'USE_A_SINALIZACAO'
