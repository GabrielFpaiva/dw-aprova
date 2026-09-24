export type StorageErrors =
	| 'ARQUIVO_NAO_ENCONTRADO'
	| 'CHAVE_INVALIDA'
	| 'FALHA_NO_ARMAZENAMENTO'
	/**
	 * O schema `storage` existe, mas o bucket de documentos não: o limite da G05 não chegaria a quem
	 * barra o upload. Configuração errada do ambiente — o Salvar falha e a regra volta junto.
	 */
	| 'BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO'
