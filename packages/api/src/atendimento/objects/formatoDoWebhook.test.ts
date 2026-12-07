import { describe, expect, it } from 'bun:test'
import { formatoDoWebhook } from './formatoDoWebhook'

const daPessoa = { sender: { id: '1784140000000001' }, recipient: { id: '17841400000000000' }, timestamp: 1 }

describe('formatoDoWebhook', () => {
	it('a mensagem em `changes`, o formato que a Duda não lê, aparece com os campos dela', () => {
		const corpo = {
			object: 'instagram',
			entry: [
				{
					id: '1',
					changes: [{ field: 'messages', value: { ...daPessoa, message: { mid: 'm', text: 'oi' } } }],
				},
			],
		}
		expect(formatoDoWebhook(corpo)).toBe(
			'objeto=instagram campos=entry.changes,field:messages,evento.sender,evento.recipient,evento.timestamp,evento.message,message.mid,message.text',
		)
	})

	it('em `messaging`, diz o que veio no lugar da mensagem, ou o que falta nela', () => {
		const com = (item: unknown) => formatoDoWebhook({ object: 'instagram', entry: [{ messaging: [item] }] })
		expect(com({ read: { mid: 'm' } })).toBe('objeto=instagram campos=entry.messaging,evento.read')
		expect(com({ message: { text: 'oi', is_echo: true } })).toBe(
			'objeto=instagram campos=entry.messaging,evento.message,message.text,message.is_echo',
		)
	})

	it('cada campo sai uma vez, com quantos eventos vierem', () => {
		const corpo = { object: 'instagram', entry: Array(50).fill({ messaging: Array(20).fill({ read: {} }) }) }
		expect(formatoDoWebhook(corpo)).toBe('objeto=instagram campos=entry.messaging,evento.read')
	})

	it('nada do corpo sai: nem valor, nem nome de campo fora da lista', () => {
		const segredo = 'Carla 83998765432\n[atendimento] linha falsa'
		const corpo = {
			object: segredo,
			[segredo]: 1,
			entry: [
				{
					id: segredo,
					[segredo]: 1,
					changes: [{ field: segredo, value: { [segredo]: 1, sender: { id: segredo } } }],
					messaging: [{ [segredo]: 1, message: { mid: segredo, text: segredo, [segredo]: segredo } }],
				},
			],
		}
		expect(formatoDoWebhook(corpo)).toBe(
			'objeto=outro campos=entry.messaging,entry.changes,evento.sender,evento.message,message.mid,message.text',
		)
	})

	it('corpo estranho não lança', () => {
		const semEventos = { entry: [null, 1, { messaging: 'x', changes: [null] }] }
		for (const corpo of [null, 'x', 1, [], {}, { entry: 'x' }, semEventos])
			expect(formatoDoWebhook(corpo)).toStartWith('objeto=ausente campos=')
	})

	it('sem campo conhecido, diz nenhum', () => {
		expect(formatoDoWebhook({ object: 'page', entry: [] })).toBe('objeto=page campos=nenhum')
	})
})
