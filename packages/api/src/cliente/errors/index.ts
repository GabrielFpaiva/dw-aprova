export type DomainErrors = 'CLIENTE_JA_TEM_CORRETOR'

/**
 * `CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO` é o fallback do `insertOrFind`: inalcançável em
 * READ COMMITTED, possível se alguém abrir a transação em REPEATABLE READ. Fica aqui, e não
 * como `Error` cru, para o Router traduzir sem vazar o CPF de ninguém na mensagem.
 */
export type ApplicationErrors =
	| 'CLIENTE_NAO_ENCONTRADO'
	| 'CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO'
	/**
	 * O cadastro manual do Hub achou o CPF **no alcance** de quem cadastra: é o estado "CPF já
	 * cadastrado" da tela (A14.1). Leva o `clienteId` em `publicDetails`, e a tela abre o cliente.
	 */
	| 'CLIENTE_JA_CADASTRADO'
	/**
	 * O CPF já é cliente, mas fora da carteira de quem cadastra: de outro corretor, ou ainda sem
	 * corretor. Não leva nada além do código, nem id, nem nome, nem de quem é (fase 1C da spec
	 * `2026-09-23-hub-sem-admin-design.md`: "CPF já cadastrado com outro corretor", sem dado nenhum).
	 */
	| 'CLIENTE_FORA_DA_CARTEIRA'
	/** O responsável não existe, não está ativo ou não é corretor. */
	| 'CORRETOR_INVALIDO'
	/** O corretor tentou cadastrar na carteira de outro; isso é redistribuição, do administrador. */
	| 'CORRETOR_DE_OUTRA_CARTEIRA'
	/** Com o bureau configurado, o cadastro consulta o crédito, e isso exige a confirmação da tela. */
	| 'CONSENTIMENTO_OBRIGATORIO'
