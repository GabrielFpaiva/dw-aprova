import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	cpfValido,
	EMAIL_MAXIMO,
	emailValido,
	formatarCpf,
	limparCodigo,
	limparCpf,
	limparEmail,
} from './mascaras'

describe('CPF', () => {
	it('colado com pontos e traço vira só dígitos', () => {
		expect(limparCpf('529.982.247-25')).toBe('52998224725')
		expect(limparCpf(' 529 982 247 25 ')).toBe('52998224725')
	})
	it('corta em 11 dígitos', () => expect(limparCpf('5299822472599')).toBe('52998224725'))
	it('formata enquanto digita', () => {
		expect(formatarCpf('529')).toBe('529')
		expect(formatarCpf('5299')).toBe('529.9')
		expect(formatarCpf('5299822')).toBe('529.982.2')
		expect(formatarCpf('52998224725')).toBe('529.982.247-25')
	})
	it('confere o dígito verificador, como o CPFSchema da API', () => {
		expect(cpfValido('52998224725')).toBe(true)
		expect(cpfValido('11144477735')).toBe(true)
		expect(cpfValido('52998224724')).toBe(false)
		expect(cpfValido('11111111111')).toBe(false)
		expect(cpfValido('5299822472')).toBe(false)
	})
})

describe('código', () => {
	it('colado com espaço ou traço vira 6 dígitos', () => {
		expect(limparCodigo('123 456')).toBe('123456')
		expect(limparCodigo('123-456')).toBe('123456')
		expect(limparCodigo('Seu código é 123456.')).toBe('123456')
		expect(limparCodigo('012345')).toBe('012345')
	})
	it('corta em 6', () => expect(limparCodigo('1234567')).toBe('123456'))
})

/**
 * A regra do `EmailSchema` da API (`z.string().trim().toLowerCase().pipe(z.email().max(160))`): a cópia é comparada
 * com a regex do Zod instalado na API, como o site faz (`EMAIL_DA_API`, review do Codex na #151).
 */
describe('e-mail igual ao da API', () => {
	const fonte = readFileSync(
		join(import.meta.dir, '..', '..', '..', 'api', 'node_modules', 'zod', 'v4', 'core', 'regexes.js'),
		'utf8',
	)
	const doZod = new RegExp((fonte.match(/export const email = \/(.+)\/;/) as RegExpMatchArray)[1] as string)

	it('as duas regras concordam', () => {
		for (const email of [
			'ana.paula.santos@gmail.com',
			"o'neil+dw@exemplo.com.br",
			'marcos..vieira@example.com',
			'marcos@example.c',
			'.marcos@example.com',
			'marcos@example..com',
		])
			expect([email, emailValido(email)]).toEqual([email, doZod.test(email)])
	})

	it('apara e baixa a caixa antes, e o teto é o da API', () => {
		expect(limparEmail('  Maria@Gmail.com ')).toBe('maria@gmail.com')
		expect(emailValido(' Maria@Gmail.com ')).toBe(true)
		expect(emailValido(`${'a'.repeat(EMAIL_MAXIMO - 10)}@exemplo.com`)).toBe(false)
		expect(EMAIL_MAXIMO).toBe(160)
	})
})
