import { describe, expect, it } from 'bun:test'
import { mascararCpf, mascararTelefone } from './mascaras'

describe('hub · máscaras', () => {
	it('o CPF mostra só o bloco do meio, como o pen (•••.482.•••-••)', () => {
		expect(mascararCpf('12348212345')).toBe('•••.482.•••-••')
	})

	it('CPF fora do formato não vaza: sai tudo mascarado', () => {
		expect(mascararCpf('123')).toBe('•••.•••.•••-••')
	})

	it('o telefone mostra DDD, o primeiro dígito e os quatro últimos', () => {
		expect(mascararTelefone('83991234821')).toBe('(83) 9••••-4821')
	})

	it('telefone ausente continua ausente', () => {
		expect(mascararTelefone(null)).toBeNull()
	})
})
