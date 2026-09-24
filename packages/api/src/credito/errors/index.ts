/**
 * `CONSULTA_JA_RESPONDIDA`: nova tentativa sobre uma consulta que o bureau já respondeu.
 * `CONSULTA_CORROMPIDA`: linha do banco que `registrar` e `registrarTentativa` nunca gravariam.
 */
export type DomainErrors = 'CONSULTA_JA_RESPONDIDA' | 'CONSULTA_CORROMPIDA'

/**
 * `CONSULTA_DENTRO_DE_TRANSACAO`: quem chamou passou `tx`. A chamada ao bureau leva até
 * `LIMITE_DA_CONSULTA_MS`, e segurar a transação (e as travas) de quem chamou durante a rede é o
 * que o `ConsultarCredito` existe para evitar.
 */
export type ApplicationErrors = 'CONSULTA_DENTRO_DE_TRANSACAO'
