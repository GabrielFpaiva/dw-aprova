import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	balaoVisto,
	CONVERSA_VAZIA,
	chatLigado,
	dispensarBalao,
	gravarConversa,
	lerConversa,
	perguntar,
	TAMANHO_DA_MENSAGEM,
	TEXTOS_DO_CHAT,
} from './chat'

const api = 'http://api.teste'
const pergunta = { sessao: null, falas: [{ de: 'pessoa' as const, texto: 'Tem em Mangabeira?' }] }
const respondendo = (corpo: unknown, status = 200) => {
	const pedidos: { url: string; corpo: unknown }[] = []
	const buscar = (async (url: string, init?: RequestInit) => {
		pedidos.push({ url, corpo: init?.body ? JSON.parse(String(init.body)) : null })
		return new Response(JSON.stringify(corpo), { status })
	}) as unknown as typeof fetch
	return { buscar, pedidos }
}

describe('perguntar', () => {
	it('manda a última fala e junta as respostas, com o WhatsApp só na última', async () => {
		const { buscar, pedidos } = respondendo({
			sessao: 's1',
			respostas: ['Tem sim.', 'Quer ver?'],
			whatsapp: true,
		})
		const conversa = await perguntar(pergunta, { api, buscar })
		expect(pedidos).toEqual([
			{ url: `${api}/chat/mensagens`, corpo: { canal: 'SITE', texto: 'Tem em Mangabeira?' } },
		])
		expect(conversa).toEqual({
			sessao: 's1',
			falas: [
				...pergunta.falas,
				{ de: 'duda', texto: 'Tem sim.' },
				{ de: 'duda', texto: 'Quer ver?', whatsapp: true },
			],
		})
	})

	it('leva a sessão nas mensagens seguintes', async () => {
		const { buscar, pedidos } = respondendo({ sessao: 's1', respostas: ['ok'], whatsapp: false })
		await perguntar({ ...pergunta, sessao: 's1' }, { api, buscar })
		expect(pedidos[0]?.corpo).toMatchObject({ sessao: 's1' })
	})

	it('qualquer falha vira a fala com o WhatsApp, e a sessão fica', async () => {
		const quedas = [
			respondendo({ error: 'MUITAS_REQUISICOES' }, 429).buscar,
			respondendo({ error: 'CHAT_NO_LIMITE' }, 503).buscar,
			respondendo({ sessao: 's1', respostas: [], whatsapp: false }).buscar,
			respondendo('texto solto').buscar,
			(async () => {
				throw new TypeError('rede')
			}) as unknown as typeof fetch,
		]
		for (const buscar of quedas) {
			const conversa = await perguntar({ ...pergunta, sessao: 's1' }, { api, buscar })
			expect(conversa.sessao).toBe('s1')
			expect(conversa.falas.at(-1)).toEqual({
				de: 'duda',
				texto: TEXTOS_DO_CHAT.semResposta,
				whatsapp: true,
			})
		}
	})

	it('o teto da mensagem é o da API', () => {
		const usecase = readFileSync(
			join(import.meta.dir, '../../api/src/atendimento/usecases/ConversarNoChat.ts'),
			'utf8',
		)
		expect(usecase).toContain(`texto: z.string().trim().min(1).max(${TAMANHO_DA_MENSAGEM})`)
	})
})

describe('chatLigado', () => {
	it('só com a API dizendo que sim', async () => {
		expect(await chatLigado({ api, buscar: respondendo({ ligado: true }).buscar })).toBe(true)
		expect(await chatLigado({ api, buscar: respondendo({ ligado: false }).buscar })).toBe(false)
		expect(await chatLigado({ api, buscar: respondendo({ ligado: true }, 500).buscar })).toBe(false)
		expect(await chatLigado({ api: '', buscar: respondendo({ ligado: true }).buscar })).toBe(false)
	})
})

describe('a conversa no aparelho', () => {
	const guardado = new Map<string, string>()
	beforeEach(() => {
		guardado.clear()
		Object.defineProperty(globalThis, 'sessionStorage', {
			configurable: true,
			value: {
				getItem: (k: string) => guardado.get(k) ?? null,
				setItem: (k: string, v: string) => guardado.set(k, v),
			},
		})
	})
	afterEach(() => {
		Reflect.deleteProperty(globalThis, 'sessionStorage')
	})

	it('volta como foi gravada; estragada ou sem armazenamento, começa do zero', () => {
		gravarConversa({ ...pergunta, sessao: 's1' })
		expect(lerConversa()).toEqual({ ...pergunta, sessao: 's1' })
		for (const estragada of ['{', '{"sessao":1,"falas":[]}', '{"sessao":null,"falas":[null]}', '[]']) {
			guardado.set('dw-chat', estragada)
			expect(lerConversa()).toEqual(CONVERSA_VAZIA)
		}
		Reflect.deleteProperty(globalThis, 'sessionStorage')
		expect(lerConversa()).toEqual(CONVERSA_VAZIA)
		gravarConversa(pergunta)
	})

	it('sem armazenamento, o balão conta como visto', () => {
		expect(balaoVisto()).toBe(true)
		dispensarBalao()
	})
})
