/**
 * `CONSULTA_JA_RESPONDIDA`: nova tentativa sobre uma consulta que o bureau já respondeu.
 * `CONSULTA_CORROMPIDA`: linha do banco que `registrar` e `registrarTentativa` nunca gravariam.
 */
export type DomainErrors = 'CONSULTA_JA_RESPONDIDA' | 'CONSULTA_CORROMPIDA'
