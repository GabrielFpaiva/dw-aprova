import { AREAS_DO_GERENTE } from '../Navbar'

export { acaoNovoLead } from '../corretor/conectadas/navbar'

/**
 * O menu do Gerente, igual em toda tela que ele abre. O botão verde fica de fora, porque o Gerente vê e não
 * opera, com uma exceção: o "Novo lead" da visão geral (decisão de 30/09, task 18), com o
 * `acaoNovoLead` daqui, que entra na fila de leads sem corretor, como a B14 (task 60).
 */
export const NAVBAR_DO_GERENTE = {
	areas: AREAS_DO_GERENTE,
}
