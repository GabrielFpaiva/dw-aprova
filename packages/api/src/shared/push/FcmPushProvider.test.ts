import 'reflect-metadata'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { FcmPushProvider } from './FcmPushProvider'

/**
 * Sem rede: o `fetch` é trocado por um que responde o token do Google e aceita a mensagem, e guarda o
 * corpo enviado ao FCM. A chave é gerada aqui, para o JWT ser assinado de verdade.
 */
describe('FcmPushProvider · corpo da mensagem', () => {
	const fetchOriginal = globalThis.fetch
	const contaOriginal = process.env.FCM_SERVICE_ACCOUNT
	let pem: string
	let mensagens: Record<string, unknown>[]

	beforeAll(async () => {
		const par = await crypto.subtle.generateKey(
			{
				name: 'RSASSA-PKCS1-v1_5',
				modulusLength: 2048,
				publicExponent: new Uint8Array([1, 0, 1]),
				hash: 'SHA-256',
			},
			true,
			['sign', 'verify'],
		)
		const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', par.privateKey))
		pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...pkcs8))}\n-----END PRIVATE KEY-----`
	})

	beforeEach(() => {
		mensagens = []
		process.env.FCM_SERVICE_ACCOUNT = JSON.stringify({
			project_id: 'teste',
			client_email: 'sa@teste',
			private_key: pem,
		})
		globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
			if (String(url).includes('oauth2.googleapis.com')) {
				return Response.json({ access_token: 'x', expires_in: 3600 })
			}
			mensagens.push(JSON.parse(String(init?.body)).message)
			return Response.json({})
		}) as typeof fetch
	})

	afterEach(() => {
		globalThis.fetch = fetchOriginal
		if (contaOriginal === undefined) delete process.env.FCM_SERVICE_ACCOUNT
		else process.env.FCM_SERVICE_ACCOUNT = contaOriginal
	})

	it('leva o prazo e o link quando vêm no envio', async () => {
		await new FcmPushProvider().enviar({
			token: 't',
			titulo: 'A',
			corpo: 'B',
			validoAte: new Date(Date.now() + 3600_000),
			link: 'https://app/minha-compra',
		})

		const m = mensagens[0] as {
			android: { ttl: string }
			webpush: { headers: { TTL: string }; fcm_options: { link: string } }
		}
		expect(m.android.ttl).toMatch(/^\d+s$/)
		const segundos = Number(m.android.ttl.slice(0, -1))
		expect(segundos).toBeGreaterThanOrEqual(3590)
		expect(segundos).toBeLessThanOrEqual(3600)
		expect(m.webpush.headers.TTL).toBe(String(segundos))
		expect(m.webpush.fcm_options.link).toBe('https://app/minha-compra')
	})

	it('sem prazo nem link, a mensagem fica como hoje', async () => {
		await new FcmPushProvider().enviar({ token: 't', titulo: 'A', corpo: 'B' })

		expect(mensagens[0]).not.toHaveProperty('android')
		expect(mensagens[0]).not.toHaveProperty('webpush')
	})

	it('prazo já vencido vira TTL zero', async () => {
		await new FcmPushProvider().enviar({
			token: 't',
			titulo: 'A',
			corpo: 'B',
			validoAte: new Date(Date.now() - 60_000),
		})

		const m = mensagens[0] as { android: { ttl: string }; webpush: { headers: { TTL: string } } }
		expect(m.android.ttl).toBe('0s')
		expect(m.webpush.headers.TTL).toBe('0')
	})
})
