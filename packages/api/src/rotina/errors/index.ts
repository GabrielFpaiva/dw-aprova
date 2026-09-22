/**
 * `JA_SINALIZADO`: a parada já tem sinal com o mesmo `desde`. Não é falha — é o índice único
 * arbitrando duas execuções simultâneas da rotina, e a rotina conta como pulado.
 */
export type ApplicationErrors = 'JA_SINALIZADO'
