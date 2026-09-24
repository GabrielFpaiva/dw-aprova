export type DomainErrors = 'CLIENTE_JA_TEM_CORRETOR'

/**
 * `CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO` é o fallback do `insertOrFind`: inalcançável em
 * READ COMMITTED, possível se alguém abrir a transação em REPEATABLE READ. Fica aqui, e não
 * como `Error` cru, para o Router traduzir sem vazar o CPF de ninguém na mensagem.
 */
export type ApplicationErrors =
	| 'CLIENTE_NAO_ENCONTRADO'
	| 'CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO'
	/** O cadastro manual do Hub achou o CPF: é o estado "CPF já cadastrado" da tela. */
	| 'CLIENTE_JA_CADASTRADO'
	/** O responsável não existe, não está ativo ou não é corretor. */
	| 'CORRETOR_INVALIDO'
	/** O corretor tentou cadastrar na carteira de outro; isso é redistribuição, do administrador. */
	| 'CORRETOR_DE_OUTRA_CARTEIRA'
	/** Com o bureau configurado, o cadastro consulta o crédito, e isso exige a confirmação da tela. */
	| 'CONSENTIMENTO_OBRIGATORIO'
