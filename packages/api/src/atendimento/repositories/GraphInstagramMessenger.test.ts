import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { GraphInstagramMessenger } from './GraphInstagramMessenger'

describe('GraphInstagramMessenger', () => {
	let fetchFalso: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>

	beforeEach(() => {
		process.env.INSTAGRAM_TOKEN = 'token-de-teste'
		fetchFalso = spyOn(globalThis, 'fetch').mockResolvedValue(
			Response.json({ recipient_id: '1784', message_id: 'mid.enviado' }),
		)
	})

	afterEach(() => {
		fetchFalso.mockRestore()
		delete process.env.INSTAGRAM_TOKEN
	})

	it('manda pela Send API v27.0 e devolve o message_id', async () => {
		expect(await new GraphInstagramMessenger().send('1784', 'Olá!')).toBe('mid.enviado')

		const [url, pedido] = fetchFalso.mock.calls[0] ?? []
		expect(url).toBe('https://graph.instagram.com/v27.0/me/messages')
		expect(pedido?.method).toBe('POST')
		expect(new Headers(pedido?.headers).get('authorization')).toBe('Bearer token-de-teste')
		expect(JSON.parse(String(pedido?.body))).toEqual({ recipient: { id: '1784' }, message: { text: 'Olá!' } })
		expect(pedido?.signal).toBeInstanceOf(AbortSignal)
	})

	it('recusa mais de 1000 bytes sem ir à rede', async () => {
		const erro = await erroDe(new GraphInstagramMessenger().send('1784', 'é'.repeat(501)))
		expect(erro.code).toBe('FALHA_NO_ENVIO')
		expect(fetchFalso).not.toHaveBeenCalled()
	})

	it('sem token, falha na hora de enviar, e não ao subir', async () => {
		delete process.env.INSTAGRAM_TOKEN
		const messenger = new GraphInstagramMessenger()
		expect((await erroDe(messenger.send('1784', 'oi'))).code).toBe('FALHA_NO_ENVIO')
		expect(fetchFalso).not.toHaveBeenCalled()
	})

	it('a recusa da Meta vira FALHA_NO_ENVIO, sem o token e sem o texto', async () => {
		fetchFalso.mockResolvedValue(Response.json({ error: { message: 'x' } }, { status: 400 }))
		const erro = await erroDe(new GraphInstagramMessenger().send('1784', 'texto secreto'))
		expect(erro.code).toBe('FALHA_NO_ENVIO')
		expect(JSON.stringify(erro)).not.toContain('token-de-teste')
		expect(JSON.stringify(erro)).not.toContain('texto secreto')
	})

	it('a resposta sem message_id é falha', async () => {
		fetchFalso.mockResolvedValue(Response.json({ recipient_id: '1784' }))
		expect((await erroDe(new GraphInstagramMessenger().send('1784', 'oi'))).code).toBe('FALHA_NO_ENVIO')
	})

	it('diz quando a Meta recusou com certeza: 4xx e falta de token, não 5xx nem rede', async () => {
		const recusada = async () =>
			(
				(await erroDe(new GraphInstagramMessenger().send('1784', 'oi'))) as unknown as {
					details: { recusada?: true }
				}
			).details.recusada ?? false

		fetchFalso.mockResolvedValue(Response.json({}, { status: 400 }))
		expect(await recusada()).toBe(true)
		fetchFalso.mockResolvedValue(Response.json({}, { status: 503 }))
		expect(await recusada()).toBe(false)
		fetchFalso.mockRejectedValue(new TypeError('rede'))
		expect(await recusada()).toBe(false)
		delete process.env.INSTAGRAM_TOKEN
		expect(await recusada()).toBe(true)
	})

	describe('perfil', () => {
		it('pede só nome e @ ao Graph, com o token', async () => {
			fetchFalso.mockResolvedValue(Response.json({ name: 'Carla Mendes', username: 'carla.m', id: '1784' }))
			expect(await new GraphInstagramMessenger().perfil('1784')).toEqual({
				nome: 'Carla Mendes',
				username: 'carla.m',
			})
			const [url, pedido] = fetchFalso.mock.calls[0] ?? []
			expect(url).toBe('https://graph.instagram.com/v27.0/1784?fields=name,username')
			expect(new Headers(pedido?.headers).get('authorization')).toBe('Bearer token-de-teste')
		})

		it('qualquer falha (bloqueou a DW, rede, sem token) é nulo, sem lançar', async () => {
			fetchFalso.mockResolvedValue(Response.json({ error: { message: 'x' } }, { status: 400 }))
			expect(await new GraphInstagramMessenger().perfil('1784')).toBeNull()
			fetchFalso.mockRejectedValue(new TypeError('rede'))
			expect(await new GraphInstagramMessenger().perfil('1784')).toBeNull()
			delete process.env.INSTAGRAM_TOKEN
			expect(await new GraphInstagramMessenger().perfil('1784')).toBeNull()
		})

		it('o id vai codificado na URL', async () => {
			fetchFalso.mockResolvedValue(Response.json({ name: 'x' }))
			await new GraphInstagramMessenger().perfil('../me')
			expect(fetchFalso.mock.calls[0]?.[0]).toBe(
				'https://graph.instagram.com/v27.0/..%2Fme?fields=name,username',
			)
		})
	})
})
