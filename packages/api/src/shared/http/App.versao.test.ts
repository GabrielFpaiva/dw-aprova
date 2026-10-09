import { describe, expect, it } from 'bun:test'
import { createApp } from './App'

describe('GET /version', () => {
	it('responde com o commit e as migrations, sem exigir login', async () => {
		const app = createApp([], { versao: async () => ({ commit: 'abc', migrations: 64 }) })
		const resposta = await app.request('/version')
		expect(resposta.status).toBe(200)
		expect(await resposta.json()).toEqual({ commit: 'abc', migrations: 64 })
	})

	it('sem a opção, a rota não existe', async () => {
		const resposta = await createApp([]).request('/version')
		expect(resposta.status).toBe(404)
	})

	it('se ler a versão falhar, responde 500 (o release trata como falha)', async () => {
		const app = createApp([], {
			versao: async () => {
				throw new Error('banco fora')
			},
		})
		expect((await app.request('/version')).status).toBe(500)
	})

	it('o /health continua igual e sem dependência do banco', async () => {
		const resposta = await createApp([]).request('/health')
		expect(await resposta.json()).toEqual({ status: 'ok' })
	})
})
