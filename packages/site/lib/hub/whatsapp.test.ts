import { describe, expect, it } from 'bun:test'
import { linkDoWhatsApp } from './whatsapp'

describe('hub · link do WhatsApp', () => {
	it('monta wa.me com o 55 e só os dígitos', () => {
		expect(linkDoWhatsApp('(83) 99999-4821')).toBe('https://wa.me/5583999994821')
	})
	it('não repete o 55 de quem já gravou com ele', () => {
		expect(linkDoWhatsApp('+55 83 99999-4821')).toBe('https://wa.me/5583999994821')
	})
	it('sem telefone, ou curto demais para ter DDD, não há link', () => {
		expect(linkDoWhatsApp(null)).toBeNull()
		expect(linkDoWhatsApp('')).toBeNull()
		expect(linkDoWhatsApp('99994821')).toBeNull()
	})
})
