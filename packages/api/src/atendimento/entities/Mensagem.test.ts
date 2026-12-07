import { describe, expect, it } from 'bun:test'
import { AutorMensagem } from '@atendimento/enums'
import { Mensagem } from './Mensagem'

const CONVERSA_ID = '0b6d1c7e-2f3a-4b5c-8d9e-1a2b3c4d5e6f'

describe('Mensagem', () => {
	it('guarda o texto aparado, o mid e a hora da mensagem', () => {
		const em = new Date('2026-12-03T12:00:00Z')
		const mensagem = Mensagem.criar({
			conversaId: CONVERSA_ID,
			autor: AutorMensagem.PESSOA,
			texto: ' oi ',
			idExterno: 'mid.1',
			em,
		})
		expect(mensagem.texto).toBe('oi')
		expect(mensagem.idExterno).toBe('mid.1')
		expect(mensagem.em).toEqual(em)
	})

	it('recusa texto em branco', () => {
		expect(() => Mensagem.criar({ conversaId: CONVERSA_ID, autor: AutorMensagem.BOT, texto: '  ' })).toThrow(
			'MENSAGEM_INVALIDA',
		)
	})

	it('recusa autor fora da lista', () => {
		expect(() =>
			Mensagem.criar({ conversaId: CONVERSA_ID, autor: 'IA' as AutorMensagem, texto: 'oi' }),
		).toThrow('MENSAGEM_INVALIDA')
	})

	it('mid em branco vira null', () => {
		expect(
			Mensagem.criar({ conversaId: CONVERSA_ID, autor: AutorMensagem.BOT, texto: 'oi', idExterno: ' ' })
				.idExterno,
		).toBeNull()
	})
})
