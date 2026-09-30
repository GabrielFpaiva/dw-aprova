import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { rotasInternas } from '@equipe/handlers'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { Papel } from '@shared/auth'
import { createApp } from '@shared/http/App'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { criarAutenticacao } from '@shared/http/middlewares/Authentication'
import { createRouter } from '@shared/http/Router'
import { BaseError } from '@shared/types/BaseError'
import { registerAll } from '@shared/types/Registry'
import { ADMIN_ID } from '@test/support'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'

/**
 * Registra no container raiz, e não num filho do `TestBed`: o `createRouter` resolve de
 * `container`, o raiz importado do tsyringe, então registro em container filho não alcança
 * rota nenhuma e todo teste responderia 500 por dependência não resolvida.
 *
 * Só o registry da equipe entra. O `SHARED_REGISTRY` fica de fora de propósito — trocar o
 * `DocumentoStorage` do raiz pelo mock afetaria outros arquivos de teste do mesmo processo.
 */
describe('rotas da equipe', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.mock)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	it('sem sessão, a rota da equipe responde 401 e não 500', async () => {
		expect((await app.request('/equipe')).status).toBe(401)
	})

	it('aceitar convite é público: sem sessão o erro é do convite, não da autenticação', async () => {
		const resposta = await app.request('/equipe/convites/naoexiste/aceitar', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ senha: 'uma-senha-bem-comprida-1234' }),
		})

		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toEqual({ error: 'CONVITE_NAO_ENCONTRADO' })
	})

	/**
	 * Sem token não há sessão, então a resposta é 401. O que este teste garante é que a rota
	 * existe, está registrada com o método certo e resolve as dependências — rota ausente
	 * responderia 404 com `ROTA_NAO_ENCONTRADA`, e dependência não resolvida, 500.
	 */
	it('a rota de disponibilidade existe e monta o usecase', async () => {
		const resposta = await app.request(`/equipe/${randomUUID()}/disponibilidade`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ disponivel: false }),
		})

		expect(resposta.status).toBe(401)
		expect(await resposta.json()).toEqual({ error: 'NAO_AUTENTICADO' })
	})

	it('todas as rotas da spec estão registradas', async () => {
		const rotas: Array<[string, string]> = [
			['POST', '/equipe/convites'],
			['POST', `/equipe/convites/${randomUUID()}/reenvio`],
			['GET', '/equipe'],
			['PATCH', `/equipe/${randomUUID()}/ativo`],
			['PATCH', `/equipe/${randomUUID()}/papel`],
			['PATCH', `/equipe/${randomUUID()}/disponibilidade`],
			['POST', '/equipe/redistribuicao'],
		]

		for (const [method, caminho] of rotas) {
			const resposta = await app.request(caminho, {
				method,
				headers: { 'content-type': 'application/json' },
				body: method === 'GET' ? undefined : '{}',
			})

			expect(await resposta.json()).not.toEqual({ error: 'ROTA_NAO_ENCONTRADA' })
		}
	})
})

/**
 * Task 64: o convite de corretor sem CRECI, WhatsApp e CPF. Sem o código no `erros` da rota, a
 * recusa virava 500 `ERRO_INESPERADO`, e a D03 não tinha como dizer o que faltou.
 */
describe('POST /equipe/convites de corretor sem os dados', () => {
	let app: Hono<HonoEnv>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.mock)
		app = new Hono<HonoEnv>()
		app.use(
			'*',
			criarAutenticacao({
				verificar: async token => {
					if (token !== 'hub-gerente') throw new BaseError('NAO_AUTENTICADO')
					return { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.GERENTE }
				},
				buscarPerfil: async () => ({ papel: Papel.GERENTE, ativo: true }),
			}),
		)
		rotasInternas(createRouter(app))
	})

	afterAll(() => {
		container.clearInstances()
	})

	it('responde 422 com o código', async () => {
		const resposta = await app.request('/equipe/convites', {
			method: 'POST',
			headers: { authorization: 'Bearer hub-gerente', 'content-type': 'application/json' },
			body: JSON.stringify({ nome: 'Novato', email: 'novato@dwimoveisjp.com.br', papel: 'CORRETOR' }),
		})

		expect(resposta.status).toBe(422)
		expect(await resposta.json()).toEqual({ error: 'DADOS_DO_CORRETOR_OBRIGATORIOS' })
	})
})

/**
 * O aceite é a única rota de escrita do módulo sem sessão. O repositório já decidiu, no
 * commit que limitou `POST /clientes/identificacao`, que rota assim leva limite próprio.
 */
describe('limite da rota pública de aceite', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.mock)
		app = createApp([rotasInternas])
	})

	it('recusa a rajada, e o que passa não é o erro do limite', async () => {
		const chamar = () =>
			app.request('/equipe/convites/naoexiste/aceitar', {
				method: 'POST',
				headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
				body: JSON.stringify({ senha: 'uma-senha-bem-comprida-1234' }),
			})

		const status: number[] = []
		for (let i = 0; i < 40; i++) status.push((await chamar()).status)

		expect(status).toContain(429)
		expect(status.filter(s => s === 404).length).toBeGreaterThan(0)
	})
})
