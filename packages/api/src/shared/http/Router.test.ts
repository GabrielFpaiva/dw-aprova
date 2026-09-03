import { beforeAll, describe, expect, it } from 'bun:test'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import { Handler } from '@shared/types/Handler'
import { Hono } from 'hono'
import { container, injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { HonoEnv } from './HonoEnv'
import { createRouter } from './Router'

const EcoInput = z.object({ id: z.string(), nome: z.string(), origem: z.string().optional() })
const EcoOutput = z.object({ id: z.string(), nome: z.string(), origem: z.string().nullable() })

@injectable()
class Eco extends Handler<typeof EcoInput, typeof EcoOutput> {
	readonly name = 'eco'
	readonly inputSchema = EcoInput
	readonly outputSchema = EcoOutput
	override readonly publico = true

	protected async handle(input: this['input']): Promise<this['output']> {
		return { id: input.id, nome: input.nome, origem: input.origem ?? null }
	}
}

@injectable()
class SoAdmin extends Handler<typeof EcoInput, typeof EcoOutput> {
	readonly name = 'so_admin'
	readonly inputSchema = EcoInput
	readonly outputSchema = EcoOutput
	override readonly papeis = [Papel.ADMIN_GERAL] as const

	protected async handle(input: this['input']): Promise<this['output']> {
		return { id: input.id, nome: input.nome, origem: null }
	}
}

const NadaInput = z.object({})
const NadaOutput = z.object({ ok: z.boolean() })

@injectable()
class Quebra extends Handler<typeof NadaInput, typeof NadaOutput> {
	readonly name = 'quebra'
	readonly inputSchema = NadaInput
	readonly outputSchema = NadaOutput
	override readonly publico = true

	protected async handle(): Promise<this['output']> {
		throw new BaseError('UNIDADE_INDISPONIVEL')
	}
}

@injectable()
class Explode extends Handler<typeof NadaInput, typeof NadaOutput> {
	readonly name = 'explode'
	readonly inputSchema = NadaInput
	readonly outputSchema = NadaOutput
	override readonly publico = true

	protected async handle(): Promise<this['output']> {
		throw new Error('conexão caiu')
	}
}

let app: Hono<HonoEnv>
let usuarioAtual: AuthenticatedUser | undefined

beforeAll(() => {
	app = new Hono<HonoEnv>()
	app.use('*', async (c, next) => {
		if (usuarioAtual) c.set('usuario', usuarioAtual)
		await next()
	})

	const rota = createRouter(app)
	rota
		.post('/eco/:id', Eco, { status: 201 })
		.get('/eco/:id', Eco)
		.post('/admin/:id', SoAdmin)
		.post('/quebra', Quebra, { erros: { UNIDADE_INDISPONIVEL: 409 } })
		.post('/explode', Explode)

	container.register(Eco, { useClass: Eco })
	container.register(SoAdmin, { useClass: SoAdmin })
	container.register(Quebra, { useClass: Quebra })
	container.register(Explode, { useClass: Explode })
})

async function chamar(caminho: string, init?: RequestInit) {
	const res = await app.request(caminho, init)
	return { status: res.status, body: await res.json() }
}

function json(body: unknown): RequestInit {
	return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

describe('createRouter', () => {
	it('junta body, query e parâmetro de rota numa entrada só', async () => {
		usuarioAtual = undefined

		const { status, body } = await chamar('/eco/42?origem=whatsapp', json({ nome: 'Ana' }))

		expect(status).toBe(201)
		expect(body).toEqual({ id: '42', nome: 'Ana', origem: 'whatsapp' })
	})

	it('não deixa o corpo sobrescrever o id da URL', async () => {
		usuarioAtual = undefined

		const { body } = await chamar('/eco/42', json({ id: '99', nome: 'Ana' }))

		expect((body as { id: string }).id).toBe('42')
	})

	it('responde 400 quando a entrada não bate com o schema', async () => {
		usuarioAtual = undefined

		const { status, body } = await chamar('/eco/42', json({}))

		expect(status).toBe(400)
		expect(body).toEqual({ error: 'ENTRADA_INVALIDA' })
	})

	it('responde 401 sem sessão em rota que exige papel', async () => {
		usuarioAtual = undefined

		const { status, body } = await chamar('/admin/1', json({ nome: 'Ana' }))

		expect(status).toBe(401)
		expect(body).toEqual({ error: 'NAO_AUTENTICADO' })
	})

	it('responde 403 quando o papel não é o exigido', async () => {
		usuarioAtual = { id: 'u1', email: 'corretor@dwaprova.com.br', papel: Papel.CORRETOR }

		const { status, body } = await chamar('/admin/1', json({ nome: 'Ana' }))

		expect(status).toBe(403)
		expect(body).toEqual({ error: 'NAO_AUTORIZADO' })
	})

	it('deixa passar o papel certo', async () => {
		usuarioAtual = { id: 'u2', email: 'admin@dwaprova.com.br', papel: Papel.ADMIN_GERAL }

		const { status, body } = await chamar('/admin/1', json({ nome: 'Ana' }))

		expect(status).toBe(200)
		expect((body as { nome: string }).nome).toBe('Ana')
	})

	it('traduz o código de domínio mapeado', async () => {
		usuarioAtual = undefined

		const { status, body } = await chamar('/quebra', json({}))

		expect(status).toBe(409)
		expect(body).toEqual({ error: 'UNIDADE_INDISPONIVEL' })
	})

	it('devolve 500 para falha não mapeada, sem vazar a mensagem', async () => {
		usuarioAtual = undefined

		const { status, body } = await chamar('/explode', json({}))

		expect(status).toBe(500)
		expect(body).toEqual({ error: 'ERRO_INESPERADO' })
	})

	it('aceita GET sem corpo', async () => {
		usuarioAtual = undefined

		const { status, body } = await chamar('/eco/7?nome=Bruna')

		expect(status).toBe(200)
		expect(body).toEqual({ id: '7', nome: 'Bruna', origem: null })
	})
})
