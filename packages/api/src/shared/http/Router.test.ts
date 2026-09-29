import { afterEach, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { MockRegistroDeAcessoNegado } from '@shared/auth/MockRegistroDeAcessoNegado'
import { Papel } from '@shared/auth/Papel'
import { RegistroDeAcessoNegado } from '@shared/auth/RegistroDeAcessoNegado'
import { BaseError } from '@shared/types/BaseError'
import { Handler } from '@shared/types/Handler'
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { container, injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { HonoEnv } from './HonoEnv'
import { createRouter } from './Router'

const EcoInput = z.object({ id: z.string(), nome: z.string(), origem: z.string().optional() })
const EcoOutput = z.object({ id: z.string(), nome: z.string(), origem: z.string().nullable() })

@injectable()
class Eco extends Handler<typeof EcoInput, typeof EcoOutput> {
	readonly name = 'eco'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = EcoInput
	readonly outputSchema = EcoOutput
	override readonly publico = true

	protected async handle(input: this['input']): Promise<this['output']> {
		return { id: input.id, nome: input.nome, origem: input.origem ?? null }
	}
}

const QuemInput = z.object({})
const QuemOutput = z.object({ clienteId: z.string().nullable() })

/** Prova que o `clienteId` do contexto HTTP chega ao usecase — é o que `ObterJornada` lê. */
@injectable()
class QuemSouEu extends Handler<typeof QuemInput, typeof QuemOutput> {
	readonly name = 'quem_sou_eu'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = QuemInput
	readonly outputSchema = QuemOutput
	override readonly publico = true

	protected async handle(_input: this['input'], ctx: { clienteId?: string }): Promise<this['output']> {
		return { clienteId: ctx.clienteId ?? null }
	}
}

@injectable()
class SoAdmin extends Handler<typeof EcoInput, typeof EcoOutput> {
	readonly name = 'so_admin'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = EcoInput
	readonly outputSchema = EcoOutput
	override readonly papeis = [Papel.DONO] as const

	protected async handle(input: this['input']): Promise<this['output']> {
		return { id: input.id, nome: input.nome, origem: null }
	}
}

const NadaInput = z.object({})
const NadaOutput = z.object({ ok: z.boolean() })

@injectable()
class Quebra extends Handler<typeof NadaInput, typeof NadaOutput> {
	readonly name = 'quebra'
	readonly auditoria = 'somente-leitura'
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
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = NadaInput
	readonly outputSchema = NadaOutput
	override readonly publico = true

	protected async handle(): Promise<this['output']> {
		throw new Error('conexão caiu')
	}
}

/**
 * A saída não bate com o próprio schema: bug do servidor, descoberto depois de o `handle` rodar
 * (e, num usecase de escrita, depois do commit). Não pode virar 400 ENTRADA_INVALIDA.
 */
@injectable()
class SaidaTorta extends Handler<typeof NadaInput, typeof NadaOutput> {
	readonly name = 'saida_torta'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = NadaInput
	readonly outputSchema = NadaOutput
	override readonly publico = true

	protected async handle(): Promise<this['output']> {
		return { ok: 'sim' } as unknown as this['output']
	}
}

let app: Hono<HonoEnv>
let usuarioAtual: AuthenticatedUser | undefined
let clienteAtual: string | undefined

/** Prova que `middlewares` roda, e que roda só na rota que o declarou. */
let passagensNaGuarda = 0
const guarda = createMiddleware<HonoEnv>(async (c, next) => {
	passagensNaGuarda += 1
	if (passagensNaGuarda > 1) return c.json({ error: 'BARRADO' }, 429)
	return next()
})

beforeAll(() => {
	app = new Hono<HonoEnv>()
	app.use('*', async (c, next) => {
		if (usuarioAtual) c.set('usuario', usuarioAtual)
		if (clienteAtual) c.set('clienteId', clienteAtual)
		await next()
	})

	const rota = createRouter(app)
	rota
		.post('/eco/:id', Eco, { status: 201 })
		.get('/eco/:id', Eco)
		.post('/admin/:id', SoAdmin)
		.post('/quebra', Quebra, { erros: { UNIDADE_INDISPONIVEL: 409 } })
		.post('/explode', Explode)
		.post('/explode/:id', Explode)
		.post('/saida-torta', SaidaTorta)
		.get('/quem', QuemSouEu)
		.post('/guardado/:id', Eco, { middlewares: [guarda] })
		.get('/guardado/:id', Eco)

	container.register(Eco, { useClass: Eco })
	container.register(SoAdmin, { useClass: SoAdmin })
	container.register(Quebra, { useClass: Quebra })
	container.register(Explode, { useClass: Explode })
	container.register(SaidaTorta, { useClass: SaidaTorta })
	container.register(QuemSouEu, { useClass: QuemSouEu })
	// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
	container.registerSingleton(RegistroDeAcessoNegado as any, MockRegistroDeAcessoNegado)
})

async function chamar(caminho: string, init?: RequestInit) {
	const res = await app.request(caminho, init)
	return { status: res.status, body: await res.json() }
}

function json(body: unknown): RequestInit {
	return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

beforeEach(() => {
	usuarioAtual = undefined
	clienteAtual = undefined
	passagensNaGuarda = 0
})

describe('createRouter', () => {
	it('junta body, query e parâmetro de rota numa entrada só', async () => {
		const { status, body } = await chamar('/eco/42?origem=whatsapp', json({ nome: 'Ana' }))

		expect(status).toBe(201)
		expect(body).toEqual({ id: '42', nome: 'Ana', origem: 'whatsapp' })
	})

	it('não deixa o corpo sobrescrever o id da URL', async () => {
		const { body } = await chamar('/eco/42', json({ id: '99', nome: 'Ana' }))

		expect((body as { id: string }).id).toBe('42')
	})

	it('responde 400 quando a entrada não bate com o schema', async () => {
		const { status, body } = await chamar('/eco/42', json({}))

		expect(status).toBe(400)
		expect(body).toEqual({ error: 'ENTRADA_INVALIDA' })
	})

	it('responde 401 sem sessão em rota que exige papel', async () => {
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

	// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
	const registroDeAcessoNegado = () =>
		container.resolve(RegistroDeAcessoNegado as any) as MockRegistroDeAcessoNegado

	it('registra a recusa em auditoria, para o aviso da tela 05', async () => {
		usuarioAtual = { id: 'u1', email: 'corretor@dwaprova.com.br', papel: Papel.CORRETOR }
		const registro = registroDeAcessoNegado()

		await chamar('/admin/1', json({ nome: 'Ana' }))

		expect(registro.registros).toContainEqual({ usuarioId: 'u1', papel: Papel.CORRETOR, usecase: 'so_admin' })
	})

	it('não registra em auditoria quando o papel é aceito', async () => {
		usuarioAtual = { id: 'u2', email: 'admin@dwaprova.com.br', papel: Papel.DONO }
		const registro = registroDeAcessoNegado()
		const antes = registro.registros.length

		await chamar('/admin/1', json({ nome: 'Ana' }))

		expect(registro.registros.length).toBe(antes)
	})

	it('deixa passar o papel certo', async () => {
		usuarioAtual = { id: 'u2', email: 'admin@dwaprova.com.br', papel: Papel.DONO }

		const { status, body } = await chamar('/admin/1', json({ nome: 'Ana' }))

		expect(status).toBe(200)
		expect((body as { nome: string }).nome).toBe('Ana')
	})

	it('traduz o código de domínio mapeado', async () => {
		const { status, body } = await chamar('/quebra', json({}))

		expect(status).toBe(409)
		expect(body).toEqual({ error: 'UNIDADE_INDISPONIVEL' })
	})

	it('devolve 500 para falha não mapeada, sem vazar a mensagem', async () => {
		const { status, body } = await chamar('/explode', json({}))

		expect(status).toBe(500)
		expect(body).toEqual({ error: 'ERRO_INESPERADO' })
	})

	it('entrega ao usecase o cliente que o middleware identificou', async () => {
		usuarioAtual = undefined
		clienteAtual = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

		const { body } = await chamar('/quem')

		expect(body).toEqual({ clienteId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731' })
	})

	it('entrega null quando não há cliente identificado', async () => {
		const { body } = await chamar('/quem')

		expect(body).toEqual({ clienteId: null })
	})

	it('roda o middleware declarado na rota, antes do usecase', async () => {
		expect((await chamar('/guardado/1', json({ nome: 'Ana' }))).status).toBe(200)

		const { status, body } = await chamar('/guardado/1', json({ nome: 'Ana' }))

		expect(status).toBe(429)
		expect(body).toEqual({ error: 'BARRADO' })
	})

	/**
	 * O middleware da rota é da rota, e não do caminho: `POST /clientes/identificacao` ter
	 * limite não pode fazer um `GET` no mesmo caminho gastar orçamento.
	 */
	it('não roda o middleware de uma rota nas outras', async () => {
		const { status } = await chamar('/guardado/1?nome=Ana')

		expect(status).toBe(200)
		expect(passagensNaGuarda).toBe(0)
	})

	it('aceita GET sem corpo', async () => {
		const { status, body } = await chamar('/eco/7?nome=Bruna')

		expect(status).toBe(200)
		expect(body).toEqual({ id: '7', nome: 'Bruna', origem: null })
	})
})

/**
 * O `onError` do App nunca é alcançado pelo que passa no `Router`, porque ele devolve a resposta
 * de erro por conta própria. Sem este log, um 500 em produção não deixa rastro no Render.
 */
describe('createRouter · log de erro do servidor', () => {
	let logs: unknown[][]
	let espiao: ReturnType<typeof spyOn>

	beforeEach(() => {
		logs = []
		espiao = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
			logs.push(args)
		})
	})

	afterEach(() => {
		espiao.mockRestore()
	})

	const texto = () => logs.map(args => args.map(a => String(a)).join(' ')).join('\n')

	it('loga o 500 com método, rota, código e stack', async () => {
		await chamar('/explode', json({}))

		expect(logs).toHaveLength(1)
		expect(texto()).toContain('POST')
		expect(texto()).toContain('/explode')
		expect(texto()).toContain('ERRO_INESPERADO')
		expect(texto()).toContain('conexão caiu')
		expect(texto()).toMatch(/at .*Router\.test\.ts/)
	})

	it('loga a rota declarada, não o caminho com o id de verdade', async () => {
		await chamar('/explode/3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731', json({}))

		expect(texto()).toContain('/explode/:id')
		expect(texto()).not.toContain('3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731')
	})

	it('não leva ao log nada do corpo da requisição', async () => {
		await chamar('/explode', json({ cpf: '52998224725', nome: 'Maria da Silva' }))

		expect(texto()).not.toContain('52998224725')
		expect(texto()).not.toContain('Maria da Silva')
	})

	it('não loga 4xx: recusa esperada não é incidente', async () => {
		await chamar('/eco/1', json({}))
		await chamar('/admin/1', json({ nome: 'Ana' }))
		await chamar('/quebra', json({}))

		expect(logs).toHaveLength(0)
	})

	it('responde 500, e não 400 ENTRADA_INVALIDA, quando a saída não bate com o schema', async () => {
		const { status, body } = await chamar('/saida-torta', json({}))

		expect(status).toBe(500)
		expect(body).toEqual({ error: 'ERRO_INESPERADO' })
		expect(logs).toHaveLength(1)
		expect(texto()).toContain('SAIDA_INVALIDA')
		expect(texto()).toContain('saida_torta')
	})

	it('continua respondendo 400 ENTRADA_INVALIDA para a entrada inválida', async () => {
		const { status, body } = await chamar('/eco/1', json({ nome: 1 }))

		expect(status).toBe(400)
		expect(body).toEqual({ error: 'ENTRADA_INVALIDA' })
	})
})
