export type DomainErrors = 'CLIENTE_JA_TEM_CORRETOR'

/**
 * `CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO` é o fallback do `insertOrFind`: inalcançável em
 * READ COMMITTED, possível se alguém abrir a transação em REPEATABLE READ. Fica aqui, e não
 * como `Error` cru, para o Router traduzir sem vazar o CPF de ninguém na mensagem.
 */
export type ApplicationErrors = 'CLIENTE_NAO_ENCONTRADO' | 'CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO'
