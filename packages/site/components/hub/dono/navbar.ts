import type { AreaHub } from '../Navbar'

/**
 * O menu do Dono, igual em toda tela que ele abre, e sem o botão verde: o Dono vê, não opera. Leads
 * entrou na task 53 (a fila da imobiliária inteira, só leitura); o `ExigePapel` põe esta mesma lista
 * em `AreasDoPapel`, para as telas que não dizem a sua.
 */
export const AREAS_DO_MENU_DO_DONO: AreaHub[] = ['visao-geral', 'leads', 'clientes', 'equipe', 'imoveis']

export const NAVBAR_DO_DONO = {
	areas: AREAS_DO_MENU_DO_DONO,
}
