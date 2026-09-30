export type DomainErrors =
	/** O follow-up já foi encerrado: nem contato nem encerramento mudam mais nada. */
	'FOLLOW_UP_ENCERRADO' | 'FOLLOW_UP_CORROMPIDO'

export type ApplicationErrors =
	/** Não existe, ou é de outro corretor. */
	| 'FOLLOW_UP_NAO_ENCONTRADO'
	/**
	 * O cliente voltou a negociar depois do follow-up (processo ou negociação nova): a fila já não o
	 * mostra, e o contato não se registra nele.
	 */
	| 'FOLLOW_UP_RETOMADO'
