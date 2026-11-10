import { Papel } from '@shared/auth'

/**
 * Quem pode ser dono de cliente, negociação, interesse, visita e lead da captura: o corretor e, desde a
 * task 118 (0078), a gerente. As três saídas — desativar, trocar de papel e passar a carteira — pedem a
 * mesma régua, e duas cópias dela acabam divergindo.
 */
export function carregaCarteira(papel: Papel): boolean {
	return papel === Papel.CORRETOR || papel === Papel.GERENTE
}
