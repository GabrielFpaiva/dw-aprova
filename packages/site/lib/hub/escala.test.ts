import { describe, expect, it } from 'bun:test'
import { ESPACO, espaco, TEXTO, texto } from './escala'

describe('escala do Hub', () => {
	it('dezesseis degraus de cada, em ordem crescente e sem valor repetido no "antes"', () => {
		for (const tabela of [TEXTO, ESPACO]) {
			expect(tabela).toHaveLength(16)
			const antes = tabela.map(d => d.antes)
			expect([...antes].sort((a, b) => a - b)).toEqual(antes)
			expect(new Set(antes).size).toBe(16)
		}
	})

	it('os nomes seguem a posição: texto-1…16 e espaco-1…16', () => {
		expect(TEXTO.map(d => d.token)).toEqual(Array.from({ length: 16 }, (_, i) => `texto-${i + 1}`))
		expect(ESPACO.map(d => d.token)).toEqual(Array.from({ length: 16 }, (_, i) => `espaco-${i + 1}`))
	})

	it('o espaço novo é ×0,75 arredondado para cima a partir de ,5', () => {
		for (const d of ESPACO) expect(d.depois).toBe(Math.floor(d.antes * 0.75 + 0.5))
	})

	it('a tabela de texto é a do spec', () => {
		expect(TEXTO.map(d => [d.antes, d.depois])).toEqual([
			[12, 14],
			[13, 15],
			[14, 16],
			[15, 17],
			[16, 18],
			[17, 19],
			[18, 20],
			[19, 21],
			[20, 22],
			[21, 23],
			[23, 26],
			[24, 27],
			[26, 29],
			[30, 33],
			[34, 37],
			[36, 40],
		])
	})

	it('os helpers devolvem a variável do degrau, e recusam valor fora da tabela', () => {
		expect(espaco(13)).toBe('var(--espaco-5)')
		expect(espaco(8)).toBe('var(--espaco-1)')
		expect(texto(14)).toBe('var(--texto-3)')
		expect(() => espaco(5)).toThrow('5px não está na escala de espaço')
		expect(() => texto(22)).toThrow('22px não está na escala de texto')
	})
})
