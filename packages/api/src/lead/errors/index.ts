export type DomainErrors =
	| 'TRANSICAO_INVALIDA'
	| 'MOTIVO_OBRIGATORIO'
	| 'LIBERACAO_EXIGE_MOTIVO'
	/** O lead da captura sem nome ou sem telefone (task 60): sem CPF, o contato é tudo o que ele tem. */
	| 'CONTATO_OBRIGATORIO'
	/** A triagem `OUTRO` sem descrição (task 62): "outro" sozinho não diz nada a quem lê a fila. */
	| 'DESCRICAO_OBRIGATORIA'
	/** Retomar a triagem que não está delegada (task 62): a tela estava velha; ela relê a fila. */
	| 'TRIAGEM_NAO_DELEGADA'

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
	/** Delegar a triagem (task 62) a quem não é correspondente ativo: ninguém a leria. */
	| 'CORRESPONDENTE_INVALIDO'
	/**
	 * Delegar, ou triar pela C01, o lead que saiu da fila do Gerente (encerrado, ou com negociação viva):
	 * a tela estava velha, e a delegação ficaria onde nenhuma lista a mostra (review da #187).
	 */
	| 'LEAD_FORA_DA_FILA'
