import { describe, expect, it } from 'bun:test'
import { WHATSAPP_DA_DW } from './contato'
import { contatoDoCorretor } from './corretor'

describe('contatoDoCorretor', () => {
	it('o WhatsApp do corretor, com o 55 do Brasil, e o nome dele no cartão e no botão', () => {
		expect(contatoDoCorretor({ primeiroNome: 'Ana', whatsapp: '83999124477' })).toEqual({
			nome: 'Ana',
			papel: 'Seu corretor na DW',
			pelaDw: false,
			rotulo: 'Falar com Ana no WhatsApp',
			link: 'https://wa.me/5583999124477',
		})
	})

	/**
	 * I5 da revisão do plano: o rótulo acompanha o destino; o nome do corretor nunca com o número da DW. O cartão vira
	 * "Equipe DW" (`w11ER`).
	 */
	it('sem WhatsApp cadastrado: o geral da DW, e o cartão e o botão dizem a DW', () => {
		expect(contatoDoCorretor({ primeiroNome: 'Ana', whatsapp: null })).toEqual({
			nome: 'Equipe DW',
			papel: 'Seu corretor ainda não tem WhatsApp aqui. Fale com a DW.',
			pelaDw: true,
			rotulo: 'Falar com a DW no WhatsApp',
			link: WHATSAPP_DA_DW,
		})
	})

	it('sem corretor: a DW, sem falar de um corretor que não há', () => {
		expect(contatoDoCorretor(null)).toEqual({
			nome: 'Equipe DW',
			papel: 'Fale com a DW pelo WhatsApp.',
			pelaDw: true,
			rotulo: 'Falar com a DW no WhatsApp',
			link: WHATSAPP_DA_DW,
		})
	})
})
