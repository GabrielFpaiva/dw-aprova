/**
 * Como a pré-aprovação do app termina (task 29, frente 4). A revisão da primeira leva dá `APROVADA`, `PENDENTE` ou
 * `IDENTIDADE_DEVOLVIDA` (R4); a recusa explícita, `RECUSADA`; a liberação do Gerente depois da conversa, `LIBERADA`
 * (R3). Cada desfecho tem o seu e-mail ao cliente (R7).
 */
export const DESFECHOS_DA_PRE_APROVACAO = [
	'APROVADA',
	'PENDENTE',
	'IDENTIDADE_DEVOLVIDA',
	'RECUSADA',
	'LIBERADA',
] as const
export type DesfechoDaPreAprovacao = (typeof DESFECHOS_DA_PRE_APROVACAO)[number]
