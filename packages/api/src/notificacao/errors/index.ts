/**
 * O que só se descobre consultando o banco.
 *
 * `NOTIFICACAO_NAO_ENCONTRADA` também cobre a notificação de outra pessoa: dizer "não é sua"
 * revelaria que o id existe.
 */
export type ApplicationErrors = 'NOTIFICACAO_NAO_ENCONTRADA'
