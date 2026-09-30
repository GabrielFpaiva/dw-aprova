export type DomainErrors =
	| 'TRANSICAO_DE_PROCESSO_INVALIDA'
	| 'PROCESSO_CORROMPIDO'
	| 'SIMULACAO_INVALIDA'
	| 'RETORNO_NAO_ADMITE_RESOLUCAO'
	/**
	 * A correção passada ao corretor ainda não foi marcada "Corrigido": o correspondente não reenvia
	 * (a tiraria da fila dele) nem registra conformidade (encerraria com ela viva).
	 */
	| 'CORRECAO_EM_ABERTO'
	/**
	 * A análise de crédito não fecha: resultado fora da lista, condicionado sem a condição (ou com ela
	 * fora do tamanho), ou condição num resultado que não é condicionado (task 65).
	 */
	| 'ANALISE_DE_CREDITO_INVALIDA'
export type ApplicationErrors =
	/** O arquivo não é o PDF do simulador da Caixa: sem o título dele na página 1, ou ilegível. */
	| 'PDF_NAO_RECONHECIDO'
	/**
	 * O arquivo não serve: a chave não é deste processo (o PDF do cliente A nunca vira do cliente B),
	 * o tipo não é PDF, o tamanho passa do teto, ou os bytes não começam por `%PDF-`.
	 */
	| 'PDF_INVALIDO'
	/** A URL de envio foi pedida, mas o arquivo não chegou ao storage. */
	| 'PDF_NAO_ENVIADO'
	/** O mesmo arquivo já é de outra simulação: o "Salvar" foi repetido. */
	| 'PDF_JA_USADO'
	/** A simulação é de antes do PDF (até 24/09/2026) e não tem arquivo para baixar. */
	| 'PDF_DA_SIMULACAO_INEXISTENTE'
	/** A simulação aponta para um arquivo que sumiu do storage. */
	| 'ARQUIVO_DA_SIMULACAO_NAO_ENCONTRADO'
	/** O tamanho declarado passa do limite da G05. */
	| 'ARQUIVO_ACIMA_DO_LIMITE'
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
