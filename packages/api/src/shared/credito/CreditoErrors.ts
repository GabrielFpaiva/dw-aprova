/**
 * As falhas do bureau: todas viram consulta `FALHOU` e voltam na reconsulta. Erro que não está
 * aqui é de programação, e sobe.
 */
export const FALHAS_DO_BUREAU = [
	'BUREAU_INDISPONIVEL',
	'BUREAU_NAO_CONFIGURADO',
	'CONTRATO_DO_SERASA_PENDENTE',
] as const

export type CreditoErrors = (typeof FALHAS_DO_BUREAU)[number]
