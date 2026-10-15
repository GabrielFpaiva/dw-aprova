import { describe, expect, it } from 'bun:test'
import { CodigoSchema, gerarCodigo, hashDe, mascararEmail } from './codigo'

describe('código da identificação', () => {
	it('tem 6 dígitos e preserva o zero à esquerda', () => {
		for (let i = 0; i < 200; i++) expect(gerarCodigo()).toMatch(/^\d{6}$/)
		expect(CodigoSchema.parse(' 012345 ')).toBe('012345')
		expect(CodigoSchema.safeParse('12345').success).toBe(false)
		expect(CodigoSchema.safeParse('12a456').success).toBe(false)
	})

	it('o hash é sha256 em hex e não contém o valor', () => {
		const h = hashDe('012345')
		expect(h).toMatch(/^[0-9a-f]{64}$/)
		expect(h).not.toContain('012345')
	})

	it('mascara o e-mail: primeira letra e domínio', () => {
		expect(mascararEmail('maria@gmail.com')).toBe('m***@gmail.com')
		expect(mascararEmail('a@dw.com.br')).toBe('a***@dw.com.br')
	})
})
