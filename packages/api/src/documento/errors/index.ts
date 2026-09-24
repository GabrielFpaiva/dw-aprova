export type DomainErrors =
	| 'TRANSICAO_DE_DOCUMENTO_INVALIDA'
	| 'MOTIVO_DE_DEVOLUCAO_OBRIGATORIO'
	| 'FINALIDADE_EXIGE_DESCRICAO'
	| 'DOCUMENTO_CORROMPIDO'

export type ApplicationErrors =
	| 'DOCUMENTO_NAO_ENCONTRADO'
	| 'DOCUMENTO_JA_ANEXADO'
	| 'DOCUMENTO_NAO_ENVIADO'
	| 'ARQUIVO_DO_DOCUMENTO_INVALIDO'
	/** Maior que o tamanho máximo por arquivo que a G05 define hoje; os detalhes trazem o limite. */
	| 'ARQUIVO_ACIMA_DO_LIMITE'
	| 'ACESSO_AO_DOCUMENTO_EXPIRADO'
	| 'TIPO_NAO_EXIGIDO'
	| 'NEGOCIACAO_NAO_ENCERRADA'
	/** O documento existe e foi aprovado, mas o arquivo sumiu do storage entre a aprovação e o download. */
	| 'ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO'
