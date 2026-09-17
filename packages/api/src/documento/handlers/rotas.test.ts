import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { rotasInternas } from '@documento/handlers'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { Papel } from '@shared/auth/Papel'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { SHARED_REGISTRY } from '@shared/registry'
import { registerAll } from '@shared/types/Registry'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'

const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

let usuarioAtual: AuthenticatedUser | undefined

/**
 * Um `Hono` só com `createRouter` + `rotasInternas`, e não `createApp`: `createApp` amarra a
 * autenticação real, que verifica assinatura de JWT contra o Supabase e não tem por que
 * entrar num teste de ordenação de rota. O molde é o de `shared/http/Router.test.ts`: o
 * usuário do contexto vem de uma variável de teste, não de um token.
 */
function montarApp(): Hono<HonoEnv> {
	const app = new Hono<HonoEnv>()
	app.use('*', async (c, next) => {
		if (usuarioAtual) c.set('usuario', usuarioAtual)
		await next()
	})
	rotasInternas(createRouter(app))
	return app
}

describe('rotas do documento', () => {
	let app: Hono<HonoEnv>

	beforeAll(() => {
		registerAll(container, DOCUMENTO_REGISTRY.mock)
		registerAll(container, CLIENTE_REGISTRY.mock)
		registerAll(container, NEGOCIACAO_REGISTRY.mock)
		registerAll(container, SHARED_REGISTRY.mock)
		app = montarApp()
	})

	beforeEach(() => {
		usuarioAtual = undefined
	})

	afterAll(() => {
		container.clearInstances()
	})

	/**
	 * A prova de verdade não é "não é 404": autenticado ou não, `/documentos/:id` também não
	 * devolveria 404 de rota ausente, e o teste passaria mesmo com a ordem errada. Só
	 * autenticado como correspondente dá para ver a diferença — registrado depois de `:id`,
	 * "revisao" cairia em `ObterDocumento`, que rejeita "revisao" como id (não é uuid) com
	 * 400, nunca com os 200 da fila de verdade.
	 */
	it('a rota fixa de revisão vem antes da rota com :id', async () => {
		usuarioAtual = { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }

		const resposta = await app.request('/documentos/revisao')

		expect(resposta.status).toBe(200)
		expect(await resposta.json()).toEqual({ documentos: [], limite: 50, offset: 0 })
	})

	it('a rota fixa de devolvidos vem antes da rota com :id', async () => {
		usuarioAtual = { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR }

		const resposta = await app.request('/documentos/devolvidos')

		expect(resposta.status).toBe(200)
		expect(await resposta.json()).toEqual({ documentos: [], limite: 50, offset: 0 })
	})

	/** `:id` continua funcionando para um uuid de verdade — a rota fixa não engoliu ela. */
	it('a rota com :id ainda responde para um documento que não existe', async () => {
		usuarioAtual = { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }

		const resposta = await app.request(`/documentos/${randomUUID()}`)

		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toEqual({ error: 'DOCUMENTO_NAO_ENCONTRADO' })
	})

	it('sem sessão, a rota de revisão responde 401 e não 500', async () => {
		expect((await app.request('/documentos/revisao')).status).toBe(401)
	})
})
