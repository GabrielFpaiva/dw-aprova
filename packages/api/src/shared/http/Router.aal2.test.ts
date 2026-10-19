import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Papel } from '@shared/auth/Papel'
import { emitirTokenDeCliente, verificarTokenDeCliente } from '@shared/auth/tokenDeCliente'
import { verifyToken } from '@shared/auth/verifyToken'
import { Handler } from '@shared/types/Handler'
import { Hono } from 'hono'
import { SignJWT } from 'jose'
import { container, injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { HonoEnv } from './HonoEnv'
import { criarAutenticacao } from './middlewares/Authentication'
import { criarIdentidadeDeCliente } from './middlewares/IdentidadeDeCliente'
import { createRouter } from './Router'

/**
 * Task 101-F: da sessão assinada até o Handler. Com `AUTH_EXIGIR_AAL2=true`, a rota do Hub recusa a sessão
 * sem o segundo fator com 401; o app do cliente, que tem token próprio (task 52), segue como antes.
 */

const SEGREDO_DO_SUPABASE = 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
const SEGREDO_DO_CLIENTE = 'segredo-do-cliente-com-tamanho-suficiente-para-hmac'
const FUNCIONARIO_ID = 'b1f0a5c2-9d3e-4a71-8c62-0f5e7d418a99'
const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const SESSAO_ID = '7c4d2e19-0a8b-4f36-9e51-2b6a8d0c4f17'

const Nada = z.object({})
const Ok = z.object({ ok: z.boolean() })
const Quem = z.object({ clienteId: z.string().nullable() })

@injectable()
class CarteiraDoCorretor extends Handler<typeof Nada, typeof Ok> {
	readonly name = 'carteira_do_corretor_aal2'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Ok
	override readonly papeis = [Papel.CORRETOR] as const

	protected async handle(): Promise<this['output']> {
		return { ok: true }
	}
}

/** Como o `ObterJornada`: pública, e lê o cliente que o `IdentidadeDeCliente` pôs no contexto. */
@injectable()
class JornadaDoCliente extends Handler<typeof Nada, typeof Quem> {
	readonly name = 'jornada_do_cliente_aal2'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Quem
	override readonly publico = true

	protected async handle(_input: this['input'], ctx: { clienteId?: string }): Promise<this['output']> {
		return { clienteId: ctx.clienteId ?? null }
	}
}

const NOMES = ['AUTH_JWKS_URL', 'AUTH_JWT_SECRET', 'CLIENTE_TOKEN_SECRET', 'AUTH_EXIGIR_AAL2'] as const
const originais = Object.fromEntries(NOMES.map(nome => [nome, process.env[nome]]))

/** Atribuir `undefined` a `process.env` grava a string "undefined"; só `delete` limpa. */
function definir(nome: string, valor: string | undefined): void {
	if (valor === undefined) delete process.env[nome]
	else process.env[nome] = valor
}

beforeEach(() => {
	definir('AUTH_JWKS_URL', undefined)
	definir('AUTH_JWT_SECRET', SEGREDO_DO_SUPABASE)
	definir('CLIENTE_TOKEN_SECRET', SEGREDO_DO_CLIENTE)
	definir('AUTH_EXIGIR_AAL2', undefined)
})

afterEach(() => {
	for (const nome of NOMES) definir(nome, originais[nome])
})

let app: Hono<HonoEnv>

beforeAll(() => {
	app = new Hono<HonoEnv>()
	// O verifyToken de verdade; o banco fica de fora, com o corretor ativo.
	app.use(
		'*',
		criarAutenticacao({
			verificar: verifyToken,
			buscarPerfil: async () => ({ papel: Papel.CORRETOR, ativo: true }),
		}),
	)
	// Sem a conferência da sessão no banco: o que importa aqui é a assinatura do token do app.
	app.use('*', criarIdentidadeDeCliente({ verificar: verificarTokenDeCliente }))

	createRouter(app).get('/hub/carteira', CarteiraDoCorretor).get('/jornada', JornadaDoCliente)

	container.register(CarteiraDoCorretor, { useClass: CarteiraDoCorretor })
	container.register(JornadaDoCliente, { useClass: JornadaDoCliente })
})

async function sessaoDoHub(aal: 'aal1' | 'aal2'): Promise<string> {
	return new SignJWT({ email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR, aal })
		.setProtectedHeader({ alg: 'HS256' })
		.setSubject(FUNCIONARIO_ID)
		.setIssuedAt()
		.setExpirationTime('1h')
		.sign(new TextEncoder().encode(SEGREDO_DO_SUPABASE))
}

async function chamar(caminho: string, token: string) {
	const res = await app.request(caminho, { headers: { authorization: `Bearer ${token}` } })
	return { status: res.status, body: await res.json() }
}

describe('rota do Hub · exigência do segundo fator', () => {
	it('com a flag ligada, responde 401 à sessão aal1', async () => {
		definir('AUTH_EXIGIR_AAL2', 'true')

		const { status, body } = await chamar('/hub/carteira', await sessaoDoHub('aal1'))

		expect(status).toBe(401)
		expect(body).toEqual({ error: 'NAO_AUTENTICADO' })
	})

	it('com a flag ligada, atende a sessão aal2', async () => {
		definir('AUTH_EXIGIR_AAL2', 'true')

		const { status } = await chamar('/hub/carteira', await sessaoDoHub('aal2'))

		expect(status).toBe(200)
	})

	it('com a flag desligada, atende a sessão aal1 como hoje', async () => {
		const { status } = await chamar('/hub/carteira', await sessaoDoHub('aal1'))

		expect(status).toBe(200)
	})

	/** O token do app não é sessão do Supabase: cai no `verifyToken` antes de a flag ser consultada. */
	it('com a flag ligada, o app do cliente segue identificado pelo token próprio', async () => {
		definir('AUTH_EXIGIR_AAL2', 'true')
		const { token } = await emitirTokenDeCliente(CLIENTE_ID, SESSAO_ID)

		const { status, body } = await chamar('/jornada', token)

		expect(status).toBe(200)
		expect(body).toEqual({ clienteId: CLIENTE_ID })
	})
})
