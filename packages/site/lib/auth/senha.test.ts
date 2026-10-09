import { describe, expect, it } from 'bun:test'
import { erroDoTamanhoDaSenha, senhaCabeNoLimite } from './senha'

/**
 * Task 40: o teto da senha é o do bcrypt no Auth, 72 bytes, e não 72 caracteres. Acento ocupa 2 bytes
 * em UTF-8, e emoji, 4.
 */
describe('senhaCabeNoLimite', () => {
	it('72 letras sem acento cabem', () => {
		expect(senhaCabeNoLimite('a'.repeat(72))).toBe(true)
	})

	it('72 caracteres com um acento não cabem: são 73 bytes', () => {
		expect(senhaCabeNoLimite(`${'a'.repeat(71)}ç`)).toBe(false)
	})

	it('36 emojis não cabem: são 144 bytes', () => {
		expect(senhaCabeNoLimite('🔑'.repeat(36))).toBe(false)
	})
})

describe('erroDoTamanhoDaSenha', () => {
	it('curta, pede 12', () => {
		expect(erroDoTamanhoDaSenha('a'.repeat(11))).toBe('A senha precisa ter pelo menos 12 caracteres.')
	})

	it('com mais de 72 caracteres, diz o máximo', () => {
		expect(erroDoTamanhoDaSenha('a'.repeat(73))).toBe('A senha pode ter no máximo 72 caracteres.')
	})

	it('dentro dos 72 caracteres mas acima dos 72 bytes, explica sem falar em bytes', () => {
		const erro = erroDoTamanhoDaSenha(`${'a'.repeat(71)}ç`)
		expect(erro).toBe(
			'A senha passou do tamanho máximo. Letras com acento e emojis ocupam mais espaço: use uma senha um pouco mais curta.',
		)
		expect(erro).not.toMatch(/byte/i)
	})

	it('de 12 a 72 caracteres que cabem, nenhum erro', () => {
		expect(erroDoTamanhoDaSenha('a'.repeat(12))).toBeNull()
		expect(erroDoTamanhoDaSenha('senha-com-acentuação')).toBeNull()
	})
})
