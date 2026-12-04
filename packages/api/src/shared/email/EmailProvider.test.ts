import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { MockEmailProvider } from './MockEmailProvider'
import { ResendEmailProvider } from './ResendEmailProvider'

function codigo(error: unknown): string {
	return (error as BaseError).code
}

describe('MockEmailProvider', () => {
	it('registra o e-mail enviado', async () => {
		const provider = new MockEmailProvider()

		await provider.enviar({
			para: 'corretor@dw.com',
			assunto: 'Novo interesse',
			html: '<p>oi</p>',
			texto: 'oi',
		})

		expect(provider.enviados).toHaveLength(1)
		expect(provider.enviados[0]?.para).toBe('corretor@dw.com')
	})

	it('guarda a versão em texto do e-mail', async () => {
		const provider = new MockEmailProvider()

		await provider.enviar({ para: 'corretor@dw.com', assunto: 'x', html: '<p>oi</p>', texto: 'oi' })

		expect(provider.enviados[0]?.texto).toBe('oi')
	})

	it('como o Resend, a mesma chave de idempotência entrega uma vez só', async () => {
		const provider = new MockEmailProvider()
		const envio = { para: 'a@dw.test', assunto: 'oi', html: '<p>oi</p>', texto: 'oi', idempotencia: 'k1' }
		await provider.enviar(envio)
		await provider.enviar(envio)
		await provider.enviar({ ...envio, idempotencia: 'k2' })
		await provider.enviar({ ...envio, idempotencia: undefined })
		await provider.enviar({ ...envio, idempotencia: undefined })
		expect(provider.entregues.map(e => e.idempotencia)).toEqual(['k1', 'k2', undefined, undefined])
		expect(provider.enviados).toHaveLength(5)
	})

	it('recusa destinatário inválido', async () => {
		const provider = new MockEmailProvider()

		const { error } = await tryCatchAsync(() =>
			provider.enviar({ para: 'não é um e-mail', assunto: 'x', html: 'x', texto: 'x' }),
		)

		expect(codigo(error)).toBe('DESTINATARIO_INVALIDO')
	})
})

describe('ResendEmailProvider', () => {
	it('exige a configuração em vez de enviar contra um remetente vazio', () => {
		const apiKey = process.env.RESEND_API_KEY
		const remetente = process.env.RESEND_FROM_EMAIL
		delete process.env.RESEND_API_KEY
		delete process.env.RESEND_FROM_EMAIL

		try {
			expect(() => new ResendEmailProvider()).toThrow('RESEND_API_KEY')
		} finally {
			if (apiKey !== undefined) process.env.RESEND_API_KEY = apiKey
			if (remetente !== undefined) process.env.RESEND_FROM_EMAIL = remetente
		}
	})

	/** Review do Codex no #74: a chave de idempotência e o cancelamento chegam ao provedor. */
	it('manda a chave de idempotência no cabeçalho e o sinal de cancelamento ao fetch', async () => {
		const ambiente = { chave: process.env.RESEND_API_KEY, remetente: process.env.RESEND_FROM_EMAIL }
		const fetchDeVerdade = globalThis.fetch
		process.env.RESEND_API_KEY = 're_teste'
		process.env.RESEND_FROM_EMAIL = 'hub@dw.com'
		let pedido: RequestInit | undefined
		globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
			pedido = init
			return new Response('{}', { status: 200 })
		}) as typeof fetch
		const controle = new AbortController()

		try {
			await new ResendEmailProvider().enviar({
				para: 'ana@dw.com',
				assunto: 'x',
				html: '<p>x</p>',
				texto: 'x',
				idempotencia: 'titular/p1/resposta/abc',
				sinal: controle.signal,
			})
		} finally {
			globalThis.fetch = fetchDeVerdade
			// `process.env.X = undefined` gravaria a string "undefined": o que não existia volta a não existir.
			if (ambiente.chave === undefined) delete process.env.RESEND_API_KEY
			else process.env.RESEND_API_KEY = ambiente.chave
			if (ambiente.remetente === undefined) delete process.env.RESEND_FROM_EMAIL
			else process.env.RESEND_FROM_EMAIL = ambiente.remetente
		}

		const cabecalhos = (pedido?.headers ?? {}) as Record<string, string>
		expect(cabecalhos['idempotency-key']).toBe('titular/p1/resposta/abc')
		expect(pedido?.signal).toBe(controle.signal)
		expect(JSON.parse(String(pedido?.body))).toHaveProperty('text', 'x')
	})

	it('manda a versão em texto ao Resend quando o envio a tem', async () => {
		const ambiente = { chave: process.env.RESEND_API_KEY, remetente: process.env.RESEND_FROM_EMAIL }
		const fetchDeVerdade = globalThis.fetch
		process.env.RESEND_API_KEY = 're_teste'
		process.env.RESEND_FROM_EMAIL = 'hub@dw.com'
		let pedido: RequestInit | undefined
		globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
			pedido = init
			return new Response('{}', { status: 200 })
		}) as typeof fetch

		try {
			await new ResendEmailProvider().enviar({
				para: 'ana@dw.com',
				assunto: 'x',
				html: '<p>x</p>',
				texto: 'x',
			})
		} finally {
			globalThis.fetch = fetchDeVerdade
			if (ambiente.chave === undefined) delete process.env.RESEND_API_KEY
			else process.env.RESEND_API_KEY = ambiente.chave
			if (ambiente.remetente === undefined) delete process.env.RESEND_FROM_EMAIL
			else process.env.RESEND_FROM_EMAIL = ambiente.remetente
		}

		expect(JSON.parse(String(pedido?.body))).toMatchObject({ html: '<p>x</p>', text: 'x' })
	})

	it('não manda text vazio ao Resend', async () => {
		const ambiente = { chave: process.env.RESEND_API_KEY, remetente: process.env.RESEND_FROM_EMAIL }
		const fetchDeVerdade = globalThis.fetch
		process.env.RESEND_API_KEY = 're_teste'
		process.env.RESEND_FROM_EMAIL = 'hub@dw.com'
		let pedido: RequestInit | undefined
		globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
			pedido = init
			return new Response('{}', { status: 200 })
		}) as typeof fetch

		try {
			await new ResendEmailProvider().enviar({
				para: 'ana@dw.com',
				assunto: 'x',
				html: '<p>x</p>',
				texto: '',
			})
		} finally {
			globalThis.fetch = fetchDeVerdade
			if (ambiente.chave === undefined) delete process.env.RESEND_API_KEY
			else process.env.RESEND_API_KEY = ambiente.chave
			if (ambiente.remetente === undefined) delete process.env.RESEND_FROM_EMAIL
			else process.env.RESEND_FROM_EMAIL = ambiente.remetente
		}

		expect(JSON.parse(String(pedido?.body))).not.toHaveProperty('text')
	})
})
