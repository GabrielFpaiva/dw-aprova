export type DomainErrors = 'CLIENTE_JA_TEM_CORRETOR' | 'RENDA_INVALIDA'

/**
 * `CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO` é o fallback do `insertOrFind`: inalcançável em
 * READ COMMITTED, possível se alguém abrir a transação em REPEATABLE READ. Fica aqui, e não
 * como `Error` cru, para o Router traduzir sem vazar o CPF de ninguém na mensagem.
 */
export type ApplicationErrors =
	| 'CLIENTE_NAO_ENCONTRADO'
	/**
	 * A identificação do app passou do limite (task 52, camada 2): o mesmo CPF mais de 5 vezes na hora, ou o
	 * teto de clientes novos pelo app. 429, sem dizer qual dos dois: a resposta não ajuda quem testa CPFs.
	 */
	| 'IDENTIFICACAO_EM_EXCESSO'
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
	/**
	 * O cliente já declarou o estado civil e o processo andou além da renda (task 106, D-10): quem troca agora é o
	 * corretor, pela B09. 409.
	 */
	| 'ESTADO_CIVIL_JA_DECLARADO'
