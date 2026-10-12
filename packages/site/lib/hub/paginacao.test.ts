import { describe, expect, it } from 'bun:test'
import { avisoDoCorte } from './paginacao'

/**
 * Task 42, primeira PR (decisão do Gabriel em 12/10): a lista que passa de 50 diz que parou, sem os
 * botões de página, que chegam na segunda PR com o desenho no pen.
 */
describe('hub · o aviso da lista cortada (task 42)', () => {
	it('com mais que uma página, diz quantas mostra de quantas, e por onde refinar', () => {
		expect(avisoDoCorte({ atual: 1, porPagina: 50, total: 132 }, 'aba')).toBe(
			'Mostrando 50 de 132. Refine pela aba.',
		)
		expect(avisoDoCorte({ atual: 1, porPagina: 50, total: 51 }, 'aba')).toBe(
			'Mostrando 50 de 51. Refine pela aba.',
		)
	})
	it('a auditoria conta eventos e refina pelos filtros: ela não tem aba', () => {
		expect(avisoDoCorte({ atual: 1, porPagina: 50, total: 132 }, 'filtros')).toBe(
			'Mostrando 50 de 132 eventos. Refine pelos filtros.',
		)
	})
	it('tudo numa página, nenhum aviso', () => {
		expect(avisoDoCorte({ atual: 1, porPagina: 50, total: 50 }, 'aba')).toBeNull()
		expect(avisoDoCorte({ atual: 1, porPagina: 50, total: 0 }, 'aba')).toBeNull()
	})
	it('a API de antes da task 42, sem `pagina`, não tem o que avisar', () => {
		expect(avisoDoCorte(undefined, 'aba')).toBeNull()
	})
})
