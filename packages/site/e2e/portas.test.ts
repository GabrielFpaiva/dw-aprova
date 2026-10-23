import { describe, expect, test } from 'bun:test'
import { lerPorta } from './portas'

describe('lerPorta', () => {
	test('sem a variável, ou vazia, a porta é a 3100', () => {
		expect(lerPorta(undefined)).toBe(3100)
		expect(lerPorta('')).toBe(3100)
	})

	test('um inteiro de 1024 a 65533 vira o número, com zeros à esquerda também', () => {
		expect(lerPorta('3150')).toBe(3150)
		expect(lerPorta('03150')).toBe(3150)
		expect(lerPorta('1024')).toBe(1024)
		expect(lerPorta('65533')).toBe(65533)
	})

	test.each([
		'abc',
		'80',
		'1023',
		'65534',
		'3150.5',
		' 3150',
		' 3150x',
		'  ',
		'3e3',
		'0x0C1E',
		'+3150',
		'70000',
	])('o valor %p lança, com o nome da variável e o valor na mensagem', valor => {
		expect(() => lerPorta(valor)).toThrow('PLAYWRIGHT_PORT')
		expect(() => lerPorta(valor)).toThrow(`"${valor}"`)
	})
})
