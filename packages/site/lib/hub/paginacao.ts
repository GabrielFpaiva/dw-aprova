/** A página que as listas do Hub recebem da API desde a task 42 (A03, B04, A07, A12). */
export interface PaginaDaLista {
	atual: number
	porPagina: number
	total: number
}

/**
 * O aviso da lista cortada (task 42, primeira PR, decidida pelo Gabriel em 12/10): a tela mostra a
 * primeira página e diz que parou, em vez de cortar calada. Os botões de página chegam na segunda PR, com
 * o desenho no pen. Sem `pagina` (a API de antes do deploy), nada a avisar.
 *
 * `refino`: a A03, a B04 e a A07 têm abas; a A12 tem filtros e conta eventos.
 */
export function avisoDoCorte(pagina: PaginaDaLista | undefined, refino: 'aba' | 'filtros'): string | null {
	if (!pagina || pagina.total <= pagina.porPagina) return null
	return refino === 'aba'
		? `Mostrando ${pagina.porPagina} de ${pagina.total}. Refine pela aba.`
		: `Mostrando ${pagina.porPagina} de ${pagina.total} eventos. Refine pelos filtros.`
}
