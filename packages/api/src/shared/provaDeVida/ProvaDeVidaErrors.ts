export type ProvaDeVidaErrors =
	| 'PROVA_DE_VIDA_NAO_CONFIGURADA'
	| 'PROVA_DE_VIDA_INDISPONIVEL'
	| 'DOCUMENTO_SEM_IMAGEM'
	/** A imagem do documento acima do teto de leitura: recusa do próprio arquivo, não falha que passa (J6). */
	| 'IMAGEM_ACIMA_DO_TETO'
