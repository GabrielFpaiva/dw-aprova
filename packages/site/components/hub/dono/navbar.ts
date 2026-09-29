import type { AreaHub } from '../Navbar'

export { acaoNovoLead } from '../corretor/conectadas/navbar'

/**
 * As áreas do menu do Dono. Leads entrou na task 53 (a fila da imobiliária inteira, só leitura); o
 * `ExigePapel` põe esta mesma lista em `AreasDoPapel`, para as telas que não dizem a sua.
 */
export const AREAS_DO_MENU_DO_DONO: AreaHub[] = ['visao-geral', 'leads', 'clientes', 'equipe', 'imoveis']

/**
 * O menu do Dono, igual em toda tela que ele abre. O botão verde fica de fora, porque o Dono vê e não
 * opera, com uma exceção: o "Novo lead" da visão geral (decisão de 30/09, task 18), com o
 * `acaoNovoLead` daqui, que vai para o corretor com menos clientes, como a B14.
 */
export const NAVBAR_DO_DONO = {
	areas: AREAS_DO_MENU_DO_DONO,
}
