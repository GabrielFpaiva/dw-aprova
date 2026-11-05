import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { MockRegistroDeAcessoNegado } from '@shared/auth/MockRegistroDeAcessoNegado'
import { Papel } from '@shared/auth/Papel'
import { RegistroDeAcessoNegado } from '@shared/auth/RegistroDeAcessoNegado'
import { verifyToken } from '@shared/auth/verifyToken'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { Hono } from 'hono'
import { SignJWT } from 'jose'
import { container, injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { HonoEnv } from './HonoEnv'
import { criarAutenticacao } from './middlewares/Authentication'
import { createRouter } from './Router'

/**
 * Task 118, passo 3 (C-4): da sessão assinada até o `papeis` do Handler. No modo corretor, a gerente entra na rota
 * do corretor, com o id dela, e não na do Gerente; sem o modo, o contrário.
 */

const SEGREDO = 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
const GERENTE = 'a1111111-1111-4111-8111-111111111111'

const Nada = z.object({})
const Quem = z.object({ id: z.string(), papel: z.string() })

@injectable()
class DoCorretor extends Handler<typeof Nada, typeof Quem> {
	readonly name = 'do_corretor_modo'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Quem
	override readonly papeis = [Papel.CORRETOR] as const

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { id: ctx.usuario!.id, papel: ctx.usuario!.papel }
	}
}

@injectable()
class DoGerente extends Handler<typeof Nada, typeof Quem> {
	readonly name = 'do_gerente_modo'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Quem
	override readonly papeis = [Papel.GERENTE] as const

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { id: ctx.usuario!.id, papel: ctx.usuario!.papel }
	}
}

let app: Hono<HonoEnv>
const segredoOriginal = process.env.AUTH_JWT_SECRET
const jwksOriginal = process.env.AUTH_JWKS_URL

beforeAll(() => {
	process.env.AUTH_JWT_SECRET = SEGREDO
	delete process.env.AUTH_JWKS_URL
	app = new Hono<HonoEnv>()
	app.use(
		'*',
		criarAutenticacao({
			verificar: verifyToken,
			buscarPerfil: async () => ({ papel: Papel.GERENTE, ativo: true }),
		}),
	)
	createRouter(app).get('/hub/corretor', DoCorretor).get('/hub/gerente', DoGerente)
	container.register(DoCorretor, { useClass: DoCorretor })
	container.register(DoGerente, { useClass: DoGerente })
})

beforeEach(() => {
	// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
	container.registerSingleton(RegistroDeAcessoNegado as any, MockRegistroDeAcessoNegado)
})

afterAll(() => {
	container.clearInstances()
	if (segredoOriginal === undefined) delete process.env.AUTH_JWT_SECRET
	else process.env.AUTH_JWT_SECRET = segredoOriginal
	if (jwksOriginal !== undefined) process.env.AUTH_JWKS_URL = jwksOriginal
})

async function chamar(caminho: string, modo?: string) {
	const token = await new SignJWT({ email: 'gerente@dwimoveisjp.com.br', papel: Papel.GERENTE, aal: 'aal1' })
		.setProtectedHeader({ alg: 'HS256' })
		.setSubject(GERENTE)
		.setIssuedAt()
		.setExpirationTime('1h')
		.sign(new TextEncoder().encode(SEGREDO))
	const headers: Record<string, string> = { authorization: `Bearer ${token}` }
	if (modo) headers['X-Hub-Modo'] = modo
	const res = await app.request(caminho, { headers })
	return { status: res.status, body: await res.json() }
}

describe('rota do Hub · modo corretor da gerente', () => {
	it('no modo, a rota do corretor responde com o id dela, e a do Gerente recusa', async () => {
		expect(await chamar('/hub/corretor', 'corretor')).toEqual({
			status: 200,
			body: { id: GERENTE, papel: Papel.CORRETOR },
		})
		expect((await chamar('/hub/gerente', 'corretor')).status).toBe(403)
	})

	it('sem o modo, a rota do Gerente responde e a do corretor recusa', async () => {
		expect((await chamar('/hub/gerente')).status).toBe(200)
		expect((await chamar('/hub/corretor')).status).toBe(403)
	})
})
