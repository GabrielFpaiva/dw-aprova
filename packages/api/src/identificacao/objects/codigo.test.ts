import { describe, expect, it } from 'bun:test'
import { createHash, createHmac } from 'node:crypto'
import { CodigoSchema, gerarCodigo, hashDe, mascararEmail } from './codigo'

describe('código da identificação', () => {
	it('tem 6 dígitos e preserva o zero à esquerda', () => {
		for (let i = 0; i < 200; i++) expect(gerarCodigo()).toMatch(/^\d{6}$/)
		expect(CodigoSchema.parse(' 012345 ')).toBe('012345')
		expect(CodigoSchema.safeParse('12345').success).toBe(false)
		expect(CodigoSchema.safeParse('12a456').success).toBe(false)
	})

	it('o hash é HMAC-SHA256 em hex, com o pepper, e não contém o valor', () => {
		const h = hashDe('012345')
		expect(h).toMatch(/^[0-9a-f]{64}$/)
		expect(h).not.toContain('012345')
		expect(h).toBe(
			createHmac('sha256', process.env.IDENTIFICACAO_PEPPER as string)
				.update('012345')
				.digest('hex'),
		)
		expect(h).not.toBe(createHash('sha256').update('012345').digest('hex'))
	})

	it('com outro pepper o hash muda', () => {
		const antes = process.env.IDENTIFICACAO_PEPPER
		const h = hashDe('012345')
		process.env.IDENTIFICACAO_PEPPER = 'outro-pepper-qualquer'
		try {
			expect(hashDe('012345')).not.toBe(h)
		} finally {
			process.env.IDENTIFICACAO_PEPPER = antes
		}
	})

	it('sem o pepper falha fechado, dizendo qual variável falta', () => {
		const antes = process.env.IDENTIFICACAO_PEPPER
		delete process.env.IDENTIFICACAO_PEPPER
		try {
			expect(() => hashDe('012345')).toThrow('IDENTIFICACAO_PEPPER')
		} finally {
			process.env.IDENTIFICACAO_PEPPER = antes
		}
	})

	it('mascara o e-mail: primeira letra e domínio', () => {
		expect(mascararEmail('maria@gmail.com')).toBe('m***@gmail.com')
		expect(mascararEmail('a@dw.com.br')).toBe('a***@dw.com.br')
	})
})
