import { describe, expect, it } from 'bun:test'
import { WHATSAPP_DA_DW } from './contato'
import { contatoDoCorretor } from './corretor'

describe('contatoDoCorretor', () => {
	it('o WhatsApp do corretor, com o 55 do Brasil, e o nome dele no botão', () => {
		expect(contatoDoCorretor({ primeiroNome: 'Ana', whatsapp: '83999124477' })).toEqual({
			rotulo: 'Falar com Ana no WhatsApp',
			link: 'https://wa.me/5583999124477',
		})
	})

	/** I5 da revisão do plano: o rótulo acompanha o destino; o nome do corretor nunca com o número da DW. */
	it('sem WhatsApp cadastrado, ou sem corretor: o geral da DW, e o botão diz a DW', () => {
		for (const corretor of [{ primeiroNome: 'Ana', whatsapp: null }, null])
			expect(contatoDoCorretor(corretor)).toEqual({
				rotulo: 'Falar com a DW no WhatsApp',
				link: WHATSAPP_DA_DW,
			})
	})
})
