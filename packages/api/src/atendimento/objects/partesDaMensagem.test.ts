import { describe, expect, it } from 'bun:test'
import { LIMITE_DA_MENSAGEM_EM_BYTES, partesDaMensagem } from './partesDaMensagem'

const bytes = (texto: string) => Buffer.byteLength(texto, 'utf8')

describe('partesDaMensagem', () => {
	it('o limite da Send API é de 1000 bytes', () => {
		expect(LIMITE_DA_MENSAGEM_EM_BYTES).toBe(1000)
	})

	it('1000 bytes cabem numa parte', () => {
		expect(partesDaMensagem('a'.repeat(1000))).toEqual(['a'.repeat(1000)])
	})

	it('1001 bytes viram duas', () => {
		expect(partesDaMensagem('a'.repeat(1001))).toHaveLength(2)
	})

	it('conta bytes, não caracteres: acento conta 2', () => {
		const partes = partesDaMensagem('é'.repeat(600))
		expect(partes).toHaveLength(2)
		for (const parte of partes) expect(bytes(parte)).toBeLessThanOrEqual(1000)
		expect(partes.join('')).toBe('é'.repeat(600))
	})

	it('não corta emoji ao meio', () => {
		const partes = partesDaMensagem('😀'.repeat(400))
		for (const parte of partes) {
			expect(bytes(parte)).toBeLessThanOrEqual(1000)
			expect(parte).not.toContain('�')
			expect([...parte].every(c => c === '😀')).toBe(true)
		}
		expect(partes.join('')).toBe('😀'.repeat(400))
	})

	it('corta no espaço, sem perder palavra', () => {
		const palavras = Array.from({ length: 500 }, (_, i) => `palavra${i}`)
		const partes = partesDaMensagem(palavras.join(' '))
		expect(partes.length).toBeGreaterThan(1)
		for (const parte of partes) {
			expect(bytes(parte)).toBeLessThanOrEqual(1000)
			expect(parte).toBe(parte.trim())
		}
		expect(partes.join(' ').split(' ')).toEqual(palavras)
	})

	it('prefere a quebra de linha ao espaço', () => {
		const primeira = 'a '.repeat(300).trim()
		const segunda = 'b '.repeat(300).trim()
		expect(partesDaMensagem(`${primeira}\n${segunda}`)).toEqual([primeira, segunda])
	})

	it('texto em branco não vira mensagem', () => {
		expect(partesDaMensagem('  \n ')).toEqual([])
	})
})
