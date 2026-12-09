import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { createApp } from '@shared/http/App'
import { SHARED_REGISTRY } from '@shared/registry'
import { registerAll } from '@shared/types/Registry'
import { TABELAS, TestBed } from '@test/support'
import { container } from 'tsyringe-neo'
import { rotasDoChat } from './chat'

describe('rotas do chat', () => {
	let bed: TestBed
	let app: ReturnType<typeof createApp>

	beforeAll(async () => {
		const registries = [SHARED_REGISTRY, INSTANCE_REGISTRY, ESTOQUE_REGISTRY, LEAD_REGISTRY]
		bed = await TestBed.create('integration', { registries, tables: TABELAS })
		for (const registro of registries) registerAll(container, registro.integration)
		app = createApp([rotasDoChat])
	})
	beforeEach(() => bed.reset())
	afterEach(() => {
		delete process.env.CHAT_LIGADO
	})
	afterAll(() => bed.destroy())

	const mandar = (corpo: unknown, ip = '200.0.0.1') =>
		app.request('/chat/mensagens', {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
			body: JSON.stringify(corpo),
		})

	it('GET /chat diz se está ligado, sem sessão', async () => {
		expect(await (await app.request('/chat')).json()).toEqual({ ligado: false })
		process.env.CHAT_LIGADO = 'true'
		expect(await (await app.request('/chat')).json()).toEqual({ ligado: true })
	})

	it('desligado responde 503, e entrada errada 400', async () => {
		expect((await mandar({ canal: 'SITE', texto: 'oi' })).status).toBe(503)
		process.env.CHAT_LIGADO = 'true'
		expect((await mandar({ canal: 'INSTAGRAM', texto: 'oi' })).status).toBe(400)
	})

	it('responde a quem não tem conta, e segura quem martela', async () => {
		process.env.CHAT_LIGADO = 'true'
		const ip = '200.0.0.2'
		const primeira = await mandar({ canal: 'SITE', texto: 'oi' }, ip)
		expect(primeira.status).toBe(200)
		expect(await primeira.json()).toMatchObject({ respostas: ['Oi!'], whatsapp: false })
		const outras: number[] = []
		for (let i = 0; i < 10; i++) outras.push((await mandar({ canal: 'SITE', texto: '' }, ip)).status)
		expect(outras.at(-1)).toBe(429)
	})
})
