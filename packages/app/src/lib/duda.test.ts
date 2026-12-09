import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CONVERSA_VAZIA, perguntar, SEM_RESPOSTA, TAMANHO_DA_MENSAGEM, whatsappDaDuda } from './duda'

const pergunta = { ...CONVERSA_VAZIA, aceitou: true, falas: [{ de: 'pessoa' as const, texto: 'oi' }] }

describe('perguntar à Duda', () => {
	it('junta as respostas, com o WhatsApp só na última, e guarda a sessão para a próxima', async () => {
		const pedidos: unknown[] = []
		const conversarNoChat = async (p: unknown) => {
			pedidos.push(p)
			return { sessao: 's1', respostas: ['Um', 'Dois'], whatsapp: true }
		}
		const conversa = await perguntar({ conversarNoChat }, pergunta)
		expect(conversa).toEqual({
			aceitou: true,
			sessao: 's1',
			falas: [...pergunta.falas, { de: 'duda', texto: 'Um' }, { de: 'duda', texto: 'Dois', whatsapp: true }],
		})
		await perguntar({ conversarNoChat }, { ...conversa, falas: [{ de: 'pessoa', texto: 'e aí' }] })
		expect(pedidos).toEqual([{ texto: 'oi' }, { texto: 'e aí', sessao: 's1' }])
	})

	it('falha ou resposta vazia viram a fala com o WhatsApp', async () => {
		const quedas = [
			async () => {
				throw new Error('rede')
			},
			async () => ({ sessao: 's1', respostas: [], whatsapp: false }),
		]
		for (const conversarNoChat of quedas) {
			const { falas } = await perguntar({ conversarNoChat }, pergunta)
			expect(falas.at(-1)).toEqual({ de: 'duda', texto: SEM_RESPOSTA, whatsapp: true })
		}
	})

	it('sem compra, o WhatsApp é o da DW', () => {
		for (const compra of [undefined, { tipo: 'vazia' as const }])
			expect(whatsappDaDuda(compra)).toStartWith('https://wa.me/558393616031?text=')
	})

	it('o teto da mensagem é o da API', () => {
		const usecase = readFileSync(
			join(import.meta.dir, '../../../api/src/atendimento/usecases/ConversarNoChat.ts'),
			'utf8',
		)
		expect(usecase).toContain(`max(${TAMANHO_DA_MENSAGEM})`)
	})
})
