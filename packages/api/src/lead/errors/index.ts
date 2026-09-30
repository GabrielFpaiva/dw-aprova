export type DomainErrors =
	| 'TRANSICAO_INVALIDA'
	| 'MOTIVO_OBRIGATORIO'
	| 'LIBERACAO_EXIGE_MOTIVO'
	/** O lead da captura sem nome ou sem telefone (task 60): sem CPF, o contato é tudo o que ele tem. */
	| 'CONTATO_OBRIGATORIO'

export type ApplicationErrors =
	| 'LEAD_NAO_ENCONTRADO'
	| 'LEAD_JA_ABERTO'
	| 'CLIENTE_NAO_ENCONTRADO'
	| 'JORNADA_NAO_BLOQUEADA'
	/**
	 * Liberar o lead de quem não tem jornada (review da #183): desde a task 60 o lead vivo não segura a
	 * negociação, e não há bloqueio a desfazer.
	 */
	| 'NADA_A_LIBERAR'
	/** O cliente já tem negociação viva: lead para ele travaria a venda em andamento. */
	| 'CLIENTE_EM_NEGOCIACAO'
