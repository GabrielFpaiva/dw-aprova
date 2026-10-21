import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { rotasInternas as rotasDaEquipe } from '@equipe/handlers'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { MockRegistroDeAcessoNegado } from '@shared/auth/MockRegistroDeAcessoNegado'
import { Papel } from '@shared/auth/Papel'
import type { PerfilDeAcesso } from '@shared/auth/PerfilDeAcesso'
import { type AcessoNegado, RegistroDeAcessoNegado } from '@shared/auth/RegistroDeAcessoNegado'
import { verifyToken } from '@shared/auth/verifyToken'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { registerAll } from '@shared/types/Registry'
import { Hono } from 'hono'
import { SignJWT } from 'jose'
import { container, injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { HonoEnv } from './HonoEnv'
import { criarAutenticacao } from './middlewares/Authentication'
import { createRouter } from './Router'

/**
 * Task 106.9: da sessão assinada até o Handler, com o middleware e o `Router` de verdade. A conta do Hub
 * que existe e está desativada recebe 403 `CONTA_DESATIVADA` em toda rota que não é `publico` nem
 * `sistema`, e a recusa fica em `acesso_negado` com o id e o papel do banco; a rota `publico` a atende
 * como anônima; o perfil inexistente segue no 401 de hoje.
 */

const SEGREDO_DO_SUPABASE = 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
const ATIVO = 'a1111111-1111-4111-8111-111111111111'
const DESATIVADO = 'd2222222-2222-4222-8222-222222222222'
const GERENTE_DESATIVADO = 'd3333333-3333-4333-8333-333333333333'
const INEXISTENTE = 'e4444444-4444-4444-8444-444444444444'

const PERFIS: Record<string, PerfilDeAcesso> = {
	[ATIVO]: { papel: Papel.CORRETOR, ativo: true },
	[DESATIVADO]: { papel: Papel.CORRETOR, ativo: false },
	[GERENTE_DESATIVADO]: { papel: Papel.GERENTE, ativo: false },
}

const Nada = z.object({})
const Ok = z.object({ ok: z.boolean() })
const Quem = z.object({ usuario: z.string().nullable() })

@injectable()
class CarteiraDoHub extends Handler<typeof Nada, typeof Ok> {
	readonly name = 'carteira_conta_desativada'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Ok
	override readonly papeis = [Papel.CORRETOR] as const

	protected async handle(): Promise<this['output']> {
		return { ok: true }
	}
}

/** Papel que o corretor não tem: o desativado recebe `CONTA_DESATIVADA`, e não `NAO_AUTORIZADO`. */
@injectable()
class SoDoGerente extends Handler<typeof Nada, typeof Ok> {
	readonly name = 'so_do_gerente_conta_desativada'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Ok
	override readonly papeis = [Papel.GERENTE] as const

	protected async handle(): Promise<this['output']> {
		return { ok: true }
	}
}

/** Como a vitrine: `publico`, e diz se viu alguém no contexto. */
@injectable()
class Vitrine extends Handler<typeof Nada, typeof Quem> {
	readonly name = 'vitrine_conta_desativada'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Quem
	override readonly publico = true

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { usuario: ctx.usuario?.id ?? null }
	}
}

@injectable()
class Rotina extends Handler<typeof Nada, typeof Ok> {
	readonly name = 'rotina_conta_desativada'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Ok
	override readonly sistema = true

	protected async handle(): Promise<this['output']> {
		return { ok: true }
	}
}

class RegistroQueFalha extends RegistroDeAcessoNegado {
	async registrar(_input: AcessoNegado): Promise<void> {
		throw new Error('banco fora do ar')
	}
}

const NOMES = ['AUTH_JWKS_URL', 'AUTH_JWT_SECRET', 'AUTH_EXIGIR_AAL2'] as const
const originais = Object.fromEntries(NOMES.map(nome => [nome, process.env[nome]]))

/** Atribuir `undefined` a `process.env` grava a string "undefined"; só `delete` limpa. */
function definir(nome: string, valor: string | undefined): void {
	if (valor === undefined) delete process.env[nome]
	else process.env[nome] = valor
}

beforeEach(() => {
	definir('AUTH_JWKS_URL', undefined)
	definir('AUTH_JWT_SECRET', SEGREDO_DO_SUPABASE)
	definir('AUTH_EXIGIR_AAL2', undefined)
	// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
	container.registerSingleton(RegistroDeAcessoNegado as any, MockRegistroDeAcessoNegado)
})

afterEach(() => {
	for (const nome of NOMES) definir(nome, originais[nome])
})

let app: Hono<HonoEnv>

beforeAll(() => {
	registerAll(container, EQUIPE_REGISTRY.mock)

	app = new Hono<HonoEnv>()
	// O verifyToken de verdade; o banco fica de fora, com o perfil de cada id.
	app.use('*', criarAutenticacao({ verificar: verifyToken, buscarPerfil: async id => PERFIS[id] ?? null }))

	createRouter(app)
		.get('/hub/carteira', CarteiraDoHub)
		.get('/hub/gerente', SoDoGerente)
		.get('/vitrine', Vitrine)
		.post('/rotina', Rotina)
	rotasDaEquipe(createRouter(app))

	container.register(CarteiraDoHub, { useClass: CarteiraDoHub })
	container.register(SoDoGerente, { useClass: SoDoGerente })
	container.register(Vitrine, { useClass: Vitrine })
	container.register(Rotina, { useClass: Rotina })
})

afterAll(() => {
	container.clearInstances()
})

async function sessao(id: string, aal: 'aal1' | 'aal2' = 'aal1'): Promise<string> {
	return new SignJWT({ email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR, aal })
		.setProtectedHeader({ alg: 'HS256' })
		.setSubject(id)
		.setIssuedAt()
		.setExpirationTime('1h')
		.sign(new TextEncoder().encode(SEGREDO_DO_SUPABASE))
}

async function chamar(caminho: string, token: string, metodo = 'GET') {
	const res = await app.request(caminho, { method: metodo, headers: { authorization: `Bearer ${token}` } })
	return { status: res.status, body: await res.json() }
}

// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
const registro = () => container.resolve(RegistroDeAcessoNegado as any) as MockRegistroDeAcessoNegado

const recusa = { status: 403, body: { error: 'CONTA_DESATIVADA' } }

describe('rota do Hub · conta desativada', () => {
	it('GET /equipe/me do desativado responde 403 CONTA_DESATIVADA', async () => {
		expect(await chamar('/equipe/me', await sessao(DESATIVADO))).toEqual(recusa)
	})

	it('GET /equipe/me do perfil inexistente segue 401', async () => {
		expect(await chamar('/equipe/me', await sessao(INEXISTENTE))).toEqual({
			status: 401,
			body: { error: 'NAO_AUTENTICADO' },
		})
	})

	it('rota com papel: o desativado recebe 403 CONTA_DESATIVADA, o ativo passa', async () => {
		expect(await chamar('/hub/carteira', await sessao(DESATIVADO))).toEqual(recusa)
		expect(await chamar('/hub/carteira', await sessao(ATIVO))).toEqual({ status: 200, body: { ok: true } })
	})

	it('rota de papel que a conta não tem: CONTA_DESATIVADA, e não NAO_AUTORIZADO', async () => {
		expect(await chamar('/hub/gerente', await sessao(DESATIVADO))).toEqual(recusa)
	})

	it('rota publico atende o desativado como anônimo', async () => {
		expect(await chamar('/vitrine', await sessao(DESATIVADO))).toEqual({
			status: 200,
			body: { usuario: null },
		})
	})

	it('rota sistema segue com a recusa de hoje', async () => {
		expect(await chamar('/rotina', await sessao(DESATIVADO), 'POST')).toEqual({
			status: 401,
			body: { error: 'NAO_AUTENTICADO' },
		})
	})

	it('grava a recusa em acesso_negado com o id e o papel do banco', async () => {
		await chamar('/equipe/me', await sessao(GERENTE_DESATIVADO))

		expect(registro().registros).toContainEqual({
			usuarioId: GERENTE_DESATIVADO,
			papel: Papel.GERENTE,
			usecase: 'meu_perfil',
		})
	})

	it('não grava acesso_negado para o perfil inexistente', async () => {
		const antes = registro().registros.length

		await chamar('/hub/carteira', await sessao(INEXISTENTE))

		expect(registro().registros.length).toBe(antes)
	})

	it('a falha ao gravar acesso_negado não troca o 403 por 500', async () => {
		// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
		container.registerInstance(RegistroDeAcessoNegado as any, new RegistroQueFalha())

		expect(await chamar('/hub/carteira', await sessao(DESATIVADO))).toEqual(recusa)
	})

	for (const flag of ['true', undefined] as const) {
		for (const aal of ['aal1', 'aal2'] as const) {
			it(`AUTH_EXIGIR_AAL2 ${flag ? 'ligado' : 'desligado'}, sessão ${aal}: CONTA_DESATIVADA`, async () => {
				definir('AUTH_EXIGIR_AAL2', flag)

				expect(await chamar('/hub/carteira', await sessao(DESATIVADO, aal))).toEqual(recusa)
				expect(await chamar('/equipe/me', await sessao(DESATIVADO, aal))).toEqual(recusa)
			})
		}
	}

	it('AUTH_EXIGIR_AAL2 ligado: a conta ativa em aal1 segue no 401 de hoje', async () => {
		definir('AUTH_EXIGIR_AAL2', 'true')

		expect(await chamar('/hub/carteira', await sessao(ATIVO, 'aal1'))).toEqual({
			status: 401,
			body: { error: 'NAO_AUTENTICADO' },
		})
	})
})
