/**
 * As regras da consulta. Constantes até a G05 (`regra_operacional`) entrar na `main`; aí viram
 * colunas editáveis, no padrão dela: uma coluna por regra, e só entra o que algum código lê.
 * A janela de reuso é regra própria, não o prazo de acesso ao documento.
 */

/** O bureau cobra por consulta, e recadastro do mesmo CPF é comum. */
export const JANELA_DE_REUSO_DIAS = 30

/** Quantas vezes a rotina tenta um CPF sem resposta antes de desistir. */
export const TETO_DE_TENTATIVAS = 5

/** O intervalo mínimo entre duas tentativas do mesmo CPF. */
export const INTERVALO_ENTRE_TENTATIVAS_MS = 60 * 60_000

/** Quanto a requisição espera o bureau antes de gravar `FALHOU`. */
export const LIMITE_DA_CONSULTA_MS = 8_000
