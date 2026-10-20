export type DomainErrors =
	| 'TRANSICAO_DE_DOCUMENTO_INVALIDA'
	| 'MOTIVO_DE_DEVOLUCAO_OBRIGATORIO'
	| 'FINALIDADE_EXIGE_DESCRICAO'
	| 'DOCUMENTO_CORROMPIDO'
	/** O `PERSONALIZADO` sem a vaga, ou um tipo da lista com vaga (task 89). */
	| 'VAGA_PERSONALIZADA_INCOERENTE'
	| 'DOCUMENTO_PERSONALIZADO_SEM_NOME'
	| 'DOCUMENTO_PERSONALIZADO_SEM_DESCRICAO'

export type ApplicationErrors =
	| 'DOCUMENTO_NAO_ENCONTRADO'
	| 'DOCUMENTO_JA_ANEXADO'
	| 'DOCUMENTO_NAO_ENVIADO'
	| 'ARQUIVO_DO_DOCUMENTO_INVALIDO'
	/** Maior que o tamanho máximo por arquivo que a G05 define hoje; os detalhes trazem o limite. */
	| 'ARQUIVO_ACIMA_DO_LIMITE'
	| 'ACESSO_AO_DOCUMENTO_EXPIRADO'
	| 'TIPO_NAO_EXIGIDO'
	/** Task 31, ruling I8: o tipo aparece em Meus documentos, mas volta pelo corretor (o RG). */
	| 'ENVIO_PELO_CORRETOR'
	/** Task 31, I2: o envio do app foi abandonado (pelo anexo do Hub ou pelo recolhimento) antes de confirmar. */
	| 'ENVIO_ABANDONADO'
	| 'NEGOCIACAO_NAO_ENCERRADA'
	/** O documento existe e foi aprovado, mas o arquivo sumiu do storage entre a aprovação e o download. */
	| 'ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO'
	/**
	 * O PDF não aceita a marca da abertura (protegido por senha, corrompido), task 34: ele não sai sem
	 * marca, então a abertura é recusada.
	 */
	| 'DOCUMENTO_NAO_CARIMBAVEL'
	/** A vaga personalizada não existe, ou é de outra negociação (task 89). */
	| 'DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO'
	/** Task 97: o pedido já tem arquivo (mesmo um envio em andamento), então não se cancela mais. */
	| 'PEDIDO_COM_ANEXO'
	/** Task 97: só quem pediu, ou o Gerente, cancela o pedido de documento personalizado. */
	| 'PEDIDO_DE_OUTRA_PESSOA'
