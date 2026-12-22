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
	/** O envio à Caixa sem o formulário assinado recebido (marco 4, task 03). */
	| 'ASSINADO_NAO_RECEBIDO'
	/** O dia do envio à Caixa, em Fortaleza, depois de hoje (task 40). */
	| 'ENVIADO_EM_NO_FUTURO'
	/** O envio à Caixa com o ano antes de 2000: erro de digitação (task 40). */
	| 'ENVIADO_EM_INVALIDO'
	/** O assinado só chega depois de o correspondente liberar o formulário (marco 2). */
	| 'FORMULARIO_NAO_LIBERADO'
	/** A chave do formulário não é deste processo (o arquivo do cliente A nunca vira o do B). */
	| 'FORMULARIO_INVALIDO'
	/** O marco já foi lançado: o aceite, a entrevista e o assinado valem uma vez por aceite. */
	| 'MARCO_JA_REGISTRADO'
	/** A entrevista só existe em processo de renda informal (`INFORMAL` ou `FORMAL_E_INFORMAL`). */
	| 'ENTREVISTA_SO_RENDA_INFORMAL'
export type ApplicationErrors =
	/**
	 * O aceite depois do "Refazer simulação" sem a simulação nova (task 87, review da #215): a antiga vale
	 * para os números que o banco mudou.
	 */
	| 'SIMULACAO_NAO_REFEITA'
	/**
	 * O aceite da simulação sem a primeira leva completa (task 45): um documento devolvido depois da
	 * sinalização, ou a renda que passou a pedir contracheque. `faltam` diz quais e quantos. O mesmo código
	 * da sinalização, que o site já traduz.
	 */
	| 'DOCUMENTACAO_INCOMPLETA'
	/** O aceite sem a renda declarada: sem ela não se sabe se a primeira leva pede contracheque (task 45). */
	| 'RENDA_NAO_DECLARADA'
	/** O envio à Caixa sem a segunda leva de documentos: `faltam` diz quais e quantos (task 03). */
	| 'SEGUNDA_LEVA_INCOMPLETA'
	/**
	 * A leva anexada, mas não aprovada pelo correspondente (task 105): a primeira, na análise de crédito e no
	 * aceite; as duas, no envio ao banco. `faltam` diz quais e quantos falta aprovar.
	 */
	| 'DOCUMENTOS_NAO_APROVADOS'
	/** O envio ao banco sem o estado civil do cliente: sem ele não se sabe qual certidão a segunda leva pede (task 105). */
	| 'ESTADO_CIVIL_NAO_DECLARADO'
	/**
	 * O print da análise de crédito não serve (task 96): a chave não é deste processo, o tipo não é
	 * imagem nem PDF, o arquivo está vazio ou passa do teto.
	 */
	| 'PRINT_INVALIDO'
	/** A URL de envio do print foi pedida, mas o arquivo não chegou ao storage. */
	| 'PRINT_NAO_ENVIADO'
	/** A análise não tem print, ou ele sumiu do storage. */
	| 'PRINT_INEXISTENTE'
	/** A URL de envio do formulário foi pedida, mas o arquivo não chegou ao storage. */
	| 'FORMULARIO_NAO_ENVIADO'
	/** O formulário liberado aponta para um arquivo que sumiu do storage, ou o processo não tem um. */
	| 'FORMULARIO_INEXISTENTE'
	/** O corretor registra o assinado só subindo o PDF dele (task 88): sem a chave, recusa. */
	| 'ASSINADO_SEM_ARQUIVO'
	/** O processo não tem o PDF assinado (o correspondente registrou sem arquivo), ou ele sumiu do storage. */
	| 'ASSINADO_INEXISTENTE'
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
	/** O "Avançar para…" da gerente (21/12), na entidade: processo encerrado não sai do lugar. */
	| 'FORCAR_DE_ETAPA_ENCERRADA'
	/** O destino não é etapa da linha do processo, ou é a atual. */
	| 'ETAPA_DE_DESTINO_INVALIDA'
	/** Voltar aos documentos recebidos apagaria a análise de crédito registrada, com a descrição e o print. */
	| 'VOLTA_APAGARIA_ANALISE_DE_CREDITO'
	/** Chegar à análise de crédito sem análise gravada pede o resultado (o `CHECK` da etapa). */
	| 'CREDITO_OBRIGATORIO'
	/**
	 * O protocolo do envio feito por fora, que se completa depois (revisão da #441): vazio ou acima de 200 caracteres.
	 */
	| 'PROTOCOLO_INVALIDO'
	/** Completar o protocolo pede o envio registrado: sem ele, o caminho é o "Registrar envio". */
	| 'PROCESSO_SEM_ENVIO'
	/**
	 * O corretor abre o processo só pela sinalização "documentação anexada", que confere a leva,
	 * atribui o correspondente e o avisa. A abertura direta pularia os três (review interna de
	 * 24/09); ela fica para o correspondente.
	 */
	| 'USE_A_SINALIZACAO'
