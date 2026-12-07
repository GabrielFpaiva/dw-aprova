import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { createHmac } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { ReceberMensagem } from '@atendimento/usecases'
import { db } from '@shared/db/drizzle'
import { conversa, mensagem } from '@shared/db/drizzle/schema'
import { createApp } from '@shared/http/App'
import { TABELAS, TestBed } from '@test/support'
import { webhookDoInstagram } from './external'

const SEGREDO = 'segredo-do-app'
const TOKEN = 'token-de-verificacao'
const corpoDe = (mid = 'mid.1') =>
	JSON.stringify({
		object: 'instagram',
		entry: [
			{
				id: '17841400000000000',
				time: 1700000000,
				messaging: [
					{
						sender: { id: '1784140000000001' },
						recipient: { id: '17841400000000000' },
						timestamp: 1700000000000,
						message: { mid, text: 'oi' },
					},
				],
			},
		],
	})
const assinar = (corpo: string, segredo = SEGREDO) =>
	`sha256=${createHmac('sha256', segredo).update(corpo).digest('hex')}`

describe('webhook do Instagram', () => {
	let bed: TestBed
	let app: ReturnType<typeof createApp>

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		app = createApp([], { rotasCruas: [webhookDoInstagram(() => bed.resolve(ReceberMensagem))] })
	})

	beforeEach(async () => {
		await bed.reset()
		process.env.INSTAGRAM_APP_SECRET = SEGREDO
		process.env.INSTAGRAM_VERIFY_TOKEN = TOKEN
	})

	afterEach(() => {
		delete process.env.INSTAGRAM_APP_SECRET
		delete process.env.INSTAGRAM_VERIFY_TOKEN
	})

	afterAll(async () => {
		await bed.destroy()
	})

	const postar = (corpo: string, assinatura: string | null = assinar(corpo)) =>
		app.request('/webhooks/instagram', {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				...(assinatura ? { 'x-hub-signature-256': assinatura } : {}),
			},
			body: corpo,
		})
	const linhas = () => db.select().from(mensagem)

	describe('GET (handshake)', () => {
		const verificar = (token: string, modo = 'subscribe') =>
			app.request(`/webhooks/instagram?hub.mode=${modo}&hub.verify_token=${token}&hub.challenge=1158201444`)

		it('com o token certo, devolve o challenge em texto puro', async () => {
			const resposta = await verificar(TOKEN)
			expect(resposta.status).toBe(200)
			expect(await resposta.text()).toBe('1158201444')
		})

		it('com o token errado, 403', async () => {
			expect((await verificar('outro')).status).toBe(403)
		})

		it('com outro modo, 403', async () => {
			expect((await verificar(TOKEN, 'unsubscribe')).status).toBe(403)
		})

		it('sem o token configurado, 403 mesmo para um token vazio', async () => {
			delete process.env.INSTAGRAM_VERIFY_TOKEN
			expect((await verificar('')).status).toBe(403)
		})
	})

	describe('POST', () => {
		it('assinado, grava e responde 200 na hora', async () => {
			const resposta = await postar(corpoDe())
			expect(resposta.status).toBe(200)
			expect(await resposta.text()).toBe('EVENT_RECEIVED')
			expect(await linhas()).toHaveLength(1)
		})

		it('com a chave ligada, a conversa vai à fila da Duda; desligada, não', async () => {
			const agendadas: string[] = []
			const comFila = createApp([], {
				rotasCruas: [
					webhookDoInstagram(
						() => bed.resolve(ReceberMensagem),
						id => agendadas.push(id),
					),
				],
			})
			const postarNa = (corpo: string) =>
				comFila.request('/webhooks/instagram', {
					method: 'POST',
					headers: { 'x-hub-signature-256': assinar(corpo) },
					body: corpo,
				})

			await postarNa(corpoDe('mid.desligada'))
			expect(agendadas).toEqual([])

			process.env.ATENDIMENTO_LIGADO = 'true'
			try {
				await postarNa(corpoDe('mid.ligada'))
				// reentregue: não é mensagem nova, não agenda de novo
				await postarNa(corpoDe('mid.ligada'))
			} finally {
				delete process.env.ATENDIMENTO_LIGADO
			}
			const [linha] = await db.select().from(conversa)
			expect(agendadas).toEqual([linha?.id ?? '?'])
		})

		it('com a assinatura errada, 401 e nada gravado', async () => {
			expect((await postar(corpoDe(), assinar(corpoDe(), 'outro'))).status).toBe(401)
			expect((await postar(corpoDe(), null)).status).toBe(401)
			expect(await linhas()).toHaveLength(0)
		})

		it('a assinatura é do corpo cru: o mesmo JSON com outro espaçamento não passa', async () => {
			const cru = corpoDe()
			const reformatado = JSON.stringify(JSON.parse(cru), null, 2)
			expect((await postar(reformatado, assinar(cru))).status).toBe(401)
		})

		it('o mesmo lote reentregue grava uma vez só', async () => {
			await postar(corpoDe())
			expect((await postar(corpoDe())).status).toBe(200)
			expect(await linhas()).toHaveLength(1)
		})

		it('JSON inválido com a assinatura certa, 400', async () => {
			expect((await postar('{nao e json')).status).toBe(400)
		})

		it('corpo acima de 1 MB, 413, antes de ler a assinatura', async () => {
			const grande = 'x'.repeat(1024 * 1024 + 1)
			expect((await postar(grande)).status).toBe(413)
		})

		it('sem o App Secret configurado, 503 e nada gravado', async () => {
			delete process.env.INSTAGRAM_APP_SECRET
			expect((await postar(corpoDe())).status).toBe(503)
			expect(await linhas()).toHaveLength(0)
		})

		it('um evento que falha responde 500, para a Meta reentregar, e o log não leva o texto', async () => {
			const falho = {
				execute: () => Promise.reject(new Error('banco fora: oi')),
			} as unknown as ReceberMensagem
			const comFalha = createApp([], { rotasCruas: [webhookDoInstagram(() => falho)] })
			const logs: string[] = []
			const original = console.error
			console.error = (...args: unknown[]) => logs.push(args.join(' '))
			try {
				const corpo = corpoDe()
				const resposta = await comFalha.request('/webhooks/instagram', {
					method: 'POST',
					headers: { 'x-hub-signature-256': assinar(corpo) },
					body: corpo,
				})
				expect(resposta.status).toBe(500)
				expect(logs.join('\n')).toContain('ERRO_INESPERADO')
				expect(logs.join('\n')).not.toContain('1784140000000001')
			} finally {
				console.error = original
			}
		})

		describe('assinado e sem evento lido', () => {
			const emChanges = JSON.stringify({
				object: 'instagram',
				entry: Array(3).fill({
					id: '17841400000000000',
					changes: [
						{
							field: 'messages',
							value: {
								sender: { id: '1784140000000001' },
								message: { mid: 'mid.x', text: 'minha renda é 2800' },
							},
						},
					],
				}),
			})
			let log: ReturnType<typeof spyOn<typeof console, 'log'>>
			beforeEach(() => {
				log = spyOn(console, 'log').mockImplementation(() => {})
			})
			afterEach(() => {
				log.mockRestore()
			})

			it('responde 200, não grava e deixa uma linha só, com o formato e sem nada do conteúdo', async () => {
				const resposta = await postar(emChanges)
				expect(resposta.status).toBe(200)
				expect(await linhas()).toHaveLength(0)
				expect(log.mock.calls).toEqual([
					[
						'[atendimento] webhook assinado sem evento lido: objeto=instagram campos=entry.changes,field:messages,evento.sender,evento.message,message.mid,message.text',
					],
				])
			})

			it('com evento lido, com a assinatura errada ou com JSON inválido, nenhuma linha', async () => {
				await postar(corpoDe())
				await postar(emChanges, assinar(emChanges, 'outro'))
				await postar('{nao e json')
				expect(log).not.toHaveBeenCalled()
			})
		})

		it('a rota não pede sessão nem passa pelo CORS do Hub', async () => {
			const comCors = createApp([], {
				origens: ['https://hub.exemplo'],
				rotasCruas: [webhookDoInstagram(() => bed.resolve(ReceberMensagem))],
			})
			const corpo = corpoDe('mid.2')
			const resposta = await comCors.request('/webhooks/instagram', {
				method: 'POST',
				headers: { 'x-hub-signature-256': assinar(corpo), authorization: 'Bearer lixo' },
				body: corpo,
			})
			expect(resposta.status).toBe(200)
		})
	})
})
