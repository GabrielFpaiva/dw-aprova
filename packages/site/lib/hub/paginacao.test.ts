import { describe, expect, it } from 'bun:test'
import { estadoDaPaginacao, lerPagina, paginaDeVolta } from './paginacao'

const P = (atual: number, total: number) => ({ atual, porPagina: 50, total })

/**
 * Task 42, segunda PR: a paginação das listas (A03, B04, A07, A12), com o texto "Mostrando 51–100 de
 * 132" e os botões Anterior e Próxima, desenhada no pen (C · Paginação, D04.1).
 */
describe('hub · a paginação das listas (task 42)', () => {
	it('na primeira página: de 1 a 50, só a Próxima', () => {
		expect(estadoDaPaginacao(P(1, 132))).toEqual({
			texto: 'Mostrando 1–50 de 132',
			anterior: null,
			proxima: 2,
		})
	})
	it('no meio: as duas', () => {
		expect(estadoDaPaginacao(P(2, 132))).toEqual({
			texto: 'Mostrando 51–100 de 132',
			anterior: 1,
			proxima: 3,
		})
	})
	it('na última, até o total, só a Anterior', () => {
		expect(estadoDaPaginacao(P(3, 132))).toEqual({
			texto: 'Mostrando 101–132 de 132',
			anterior: 2,
			proxima: null,
		})
	})
	it('a auditoria conta eventos', () => {
		expect(estadoDaPaginacao(P(2, 132), 'eventos')?.texto).toBe('Mostrando 51–100 de 132 eventos')
	})
	it('tudo numa página, ou a API de antes sem `pagina`: nada', () => {
		expect(estadoDaPaginacao(P(1, 50))).toBeNull()
		expect(estadoDaPaginacao(P(1, 0))).toBeNull()
		expect(estadoDaPaginacao(undefined)).toBeNull()
	})
	it('a página vazia depois do fim não monta paginação: a tela volta para a última', () => {
		expect(estadoDaPaginacao(P(4, 132))).toBeNull()
		expect(paginaDeVolta(P(4, 132), 0)).toBe(3)
		expect(paginaDeVolta(P(9, 51), 0)).toBe(2)
		// nada a voltar: dentro do fim, ou o recorte ficou vazio de vez (volta à primeira, que diz "nenhum")
		expect(paginaDeVolta(P(2, 132), 50)).toBeNull()
		expect(paginaDeVolta(P(3, 0), 0)).toBe(1)
		expect(paginaDeVolta(P(1, 0), 0)).toBeNull()
		expect(paginaDeVolta(undefined, 0)).toBeNull()
	})
	/**
	 * Review da #247: a página vazia pode ser do cache, com a releitura a caminho e a lista já maior. A
	 * volta espera a resposta da vez: relendo, nada.
	 */
	it('relendo, a página vazia do cache não manda voltar', () => {
		expect(paginaDeVolta(P(4, 132), 0, true)).toBeNull()
		expect(paginaDeVolta(P(4, 132), 0, false)).toBe(3)
	})
	it('a página da URL: inteiro a partir de 1; o resto é a primeira', () => {
		const da = (valor: string | null) =>
			lerPagina(new URLSearchParams(valor === null ? '' : `pagina=${valor}`))
		expect(da('2')).toBe(2)
		for (const valor of [null, '', '0', '-1', '1.5', 'abc', '2abc']) expect(da(valor)).toBe(1)
		// review da #247: acima do inteiro seguro a API recusa (`z.number().int()`) e a tela caía no erro
		expect(da(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER)
		for (const valor of ['100000000000000000000', '9'.repeat(400)]) expect(da(valor)).toBe(1)
	})
})
