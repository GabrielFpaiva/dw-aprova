import { describe, expect, it } from 'bun:test'
import { TelefoneComDdiSchema } from '../../../api/src/shared/objects/Telefone'
import { formatarWhatsapp, whatsappValido } from './whatsapp'

const EXEMPLOS = [
	'83998765432',
	'(83) 99876-5432',
	'+55 83 99876-5432',
	'8332225555',
	'99876-5432',
	'839987654321234',
	'',
	'5583998765432',
]

describe('o WhatsApp da tela do contato (05K)', () => {
	it('aceita com DDD, com ou sem o 55 e a máscara', () => {
		for (const t of ['83998765432', '(83) 99876-5432', '+55 83 99876-5432', '8332225555'])
			expect(whatsappValido(t)).toBe(true)
	})
	it('recusa curto, longo e vazio', () => {
		for (const t of ['99876-5432', '839987654321234', '']) expect(whatsappValido(t)).toBe(false)
	})
	it('a mesma régua da API (`TelefoneComDdiSchema`)', () => {
		for (const t of EXEMPLOS) expect(whatsappValido(t)).toBe(TelefoneComDdiSchema.safeParse(t).success)
	})
	it('a máscara do desenho: (83) 9 9999-0000', () => {
		expect(formatarWhatsapp('83999990000')).toBe('(83) 9 9999-0000')
		expect(formatarWhatsapp('8332225555')).toBe('(83) 3222-5555')
		expect(formatarWhatsapp('839')).toBe('(83) 9')
		expect(formatarWhatsapp('8')).toBe('(8')
	})
})
