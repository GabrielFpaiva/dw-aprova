import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { auth } from '@shared/auth/Auth'
import { criarUsuarioInterno } from '@shared/auth/CriarUsuarioInterno'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { sql } from 'drizzle-orm'
import { container, injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { createApp } from './App'

const Input = z.object({})
const Output = z.object({ email: z.string().nullable(), papel: z.string().nullable() })

@injectable()
class QuemSouEu extends Handler<typeof Input, typeof Output> {
	readonly name = 'quem_sou_eu'
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { email: ctx.usuario?.email ?? null, papel: ctx.usuario?.papel ?? null }
	}
}

@injectable()
class SoAdminGeral extends Handler<typeof Input, typeof Output> {
	readonly name = 'so_admin_geral'
	readonly inputSchema = Input
	readonly outputSchema = Output
	override readonly papeis = [Papel.ADMIN_GERAL] as const

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { email: ctx.usuario?.email ?? null, papel: ctx.usuario?.papel ?? null }
	}
}

const app = createApp([
	rota => {
		rota.get('/eu', QuemSouEu).get('/so-admin', SoAdminGeral)
	},
])

const SENHA = 'senha-de-teste-1234'
const EMAIL_CORRETOR = 'marina@dwaprova.com.br'
const EMAIL_ADMIN = 'gabriel@dwaprova.com.br'

async function logar(email: string): Promise<string> {
	const res = await auth.api.signInEmail({
		body: { email, password: SENHA },
		asResponse: true,
	})

	const cookie = res.headers.get('set-cookie')
	if (!cookie) throw new Error(`login falhou para ${email}`)
	return cookie
}

function comCookie(cookie?: string): RequestInit {
	return cookie ? { headers: { cookie } } : {}
}

beforeAll(() => {
	container.register(QuemSouEu, { useClass: QuemSouEu })
	container.register(SoAdminGeral, { useClass: SoAdminGeral })
})

beforeEach(async () => {
	for (const tabela of ['session', 'account', 'two_factor', '"user"']) {
		await db.execute(sql.raw(`TRUNCATE TABLE ${tabela} CASCADE`))
	}
})

afterAll(async () => {
	for (const tabela of ['session', 'account', 'two_factor', '"user"']) {
		await db.execute(sql.raw(`TRUNCATE TABLE ${tabela} CASCADE`))
	}
})

describe('autenticação de ponta a ponta', () => {
	it('segue anônimo quando não há sessão', async () => {
		const res = await app.request('/eu')

		expect(res.status).toBe(401)
		expect(await res.json()).toEqual({ error: 'NAO_AUTENTICADO' })
	})

	it('reconhece quem está logado e carrega o papel do banco', async () => {
		await criarUsuarioInterno({
			nome: 'Marina Souza',
			email: EMAIL_CORRETOR,
			senha: SENHA,
			papel: Papel.CORRETOR,
		})

		const res = await app.request('/eu', comCookie(await logar(EMAIL_CORRETOR)))

		expect(res.status).toBe(200)
		expect(await res.json()).toEqual({ email: EMAIL_CORRETOR, papel: Papel.CORRETOR })
	})

	it('barra o corretor numa rota de administrador', async () => {
		await criarUsuarioInterno({
			nome: 'Marina Souza',
			email: EMAIL_CORRETOR,
			senha: SENHA,
			papel: Papel.CORRETOR,
		})

		const res = await app.request('/so-admin', comCookie(await logar(EMAIL_CORRETOR)))

		expect(res.status).toBe(403)
		expect(await res.json()).toEqual({ error: 'NAO_AUTORIZADO' })
	})

	it('deixa o administrador passar na mesma rota', async () => {
		await criarUsuarioInterno({
			nome: 'Gabriel Ferreira',
			email: EMAIL_ADMIN,
			senha: SENHA,
			papel: Papel.ADMIN_GERAL,
		})

		const res = await app.request('/so-admin', comCookie(await logar(EMAIL_ADMIN)))

		expect(res.status).toBe(200)
		expect(await res.json()).toEqual({ email: EMAIL_ADMIN, papel: Papel.ADMIN_GERAL })
	})

	it('ignora cookie forjado', async () => {
		await criarUsuarioInterno({
			nome: 'Marina Souza',
			email: EMAIL_CORRETOR,
			senha: SENHA,
			papel: Papel.CORRETOR,
		})

		const res = await app.request('/eu', comCookie('better-auth.session_token=inventado.assinatura'))

		expect(res.status).toBe(401)
	})

	it('recusa senha errada', async () => {
		await criarUsuarioInterno({
			nome: 'Marina Souza',
			email: EMAIL_CORRETOR,
			senha: SENHA,
			papel: Papel.CORRETOR,
		})

		const res = await auth.api.signInEmail({
			body: { email: EMAIL_CORRETOR, password: 'senha-errada-mesmo' },
			asResponse: true,
		})

		expect(res.status).not.toBe(200)
	})

	it('não deixa criar conta pelo endpoint público de cadastro', async () => {
		const res = await app.request('/api/auth/sign-up/email', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				email: 'invasor@exemplo.com',
				password: SENHA,
				name: 'Invasor',
				papel: Papel.ADMIN_GERAL,
			}),
		})

		expect(res.status).not.toBe(200)
	})
})
