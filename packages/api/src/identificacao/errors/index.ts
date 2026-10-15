export type DomainErrors = 'CODIGO_INVALIDO' | 'DESAFIO_EXPIRADO' | 'DESAFIO_INVALIDO'

/**
 * `IDENTIFICACAO_EM_EXCESSO` é o mesmo código da camada 2 (`@cliente/errors`): o app trata um só 429.
 * `SESSAO_INVALIDA` não diz se o refresh venceu, foi revogado ou reaproveitado: o app volta para o CPF nos três.
 */
export type ApplicationErrors = 'IDENTIFICACAO_EM_EXCESSO' | 'SESSAO_INVALIDA' | 'DESAFIO_INVALIDO'
