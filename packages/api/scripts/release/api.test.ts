import { describe, expect, it } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { HttpApiProbe } from './api'

function sonda(rotas: Record<string, { status: number; body: unknown }>) {
	const urls: string[] = []
	const fetchFn = (async (url: string) => {
		urls.push(url)
		const rota = rotas[new URL(url).pathname] ?? { status: 404, body: {} }
		return { ok: rota.status < 400, status: rota.status, json: async () => rota.body }
	}) as unknown as typeof fetch
	return { urls, probe: new HttpApiProbe('https://api.exemplo.com/', fetchFn) }
}

describe('HttpApiProbe', () => {
	it('healthy é true quando /health responde 2xx, tirando a barra final da base', async () => {
		const { urls, probe } = sonda({ '/health': { status: 200, body: { status: 'ok' } } })
		expect(await probe.healthy()).toBe(true)
		expect(urls[0]).toBe('https://api.exemplo.com/health')
	})

	it('healthy é false quando /health responde erro', async () => {
		expect(await sonda({ '/health': { status: 503, body: {} } }).probe.healthy()).toBe(false)
	})

	it('version devolve commit e migrations', async () => {
		const { probe } = sonda({ '/version': { status: 200, body: { commit: 'abc', migrations: 64 } } })
		expect(await probe.version()).toEqual({ commit: 'abc', migrations: 64 })
	})

	it('version lança quando /version responde erro (banco fora do ar)', async () => {
		const erro = await erroDe(sonda({ '/version': { status: 500, body: {} } }).probe.version())
		expect(erro.message).toContain('500')
	})
})
