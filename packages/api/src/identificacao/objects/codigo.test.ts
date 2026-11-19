import { describe, expect, it } from 'bun:test'
import { createHash, createHmac } from 'node:crypto'
import { CodigoSchema, codigoDeRevisao, gerarCodigo, hashDe, mascararEmail } from './codigo'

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

describe('código fixo da revisão da loja', () => {
	const CPF = '11144477735'
	const com = (cpf: string | undefined, codigo: string | undefined, f: () => void) => {
		const antes = { c: process.env.REVISAO_CPF, k: process.env.REVISAO_CODIGO }
		const poe = (n: string, v: string | undefined) => {
			if (v === undefined) delete process.env[n]
			else process.env[n] = v
		}
		poe('REVISAO_CPF', cpf)
		poe('REVISAO_CODIGO', codigo)
		try {
			f()
		} finally {
			poe('REVISAO_CPF', antes.c)
			poe('REVISAO_CODIGO', antes.k)
		}
	}

	it('devolve o código fixo só para o CPF configurado', () => {
		com(CPF, '123456', () => {
			expect(codigoDeRevisao(hashDe(CPF))).toBe('123456')
			expect(codigoDeRevisao(hashDe('52998224725'))).toBeNull()
		})
	})

	it('sem as duas variáveis, ou com código que não tem 6 dígitos, não há exceção', () => {
		com(undefined, undefined, () => expect(codigoDeRevisao(hashDe(CPF))).toBeNull())
		com(CPF, undefined, () => expect(codigoDeRevisao(hashDe(CPF))).toBeNull())
		com(undefined, '123456', () => expect(codigoDeRevisao(hashDe(CPF))).toBeNull())
		com(CPF, '12345', () => expect(codigoDeRevisao(hashDe(CPF))).toBeNull())
		com(CPF, 'abcdef', () => expect(codigoDeRevisao(hashDe(CPF))).toBeNull())
	})
})
