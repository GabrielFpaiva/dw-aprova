import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { SignJWT } from 'jose'
import { Papel } from './Papel'
import { verifyToken } from './verifyToken'

const SEGREDO = 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
const ID = 'b1f0a5c2-9d3e-4a71-8c62-0f5e7d418a99'

const jwksOriginal = process.env.AUTH_JWKS_URL
const segredoOriginal = process.env.AUTH_JWT_SECRET

/** Atribuir `undefined` a `process.env` grava a string "undefined"; só `delete` limpa. */
function definir(nome: string, valor: string | undefined): void {
	if (valor === undefined) delete process.env[nome]
	else process.env[nome] = valor
}

beforeEach(() => {
	definir('AUTH_JWKS_URL', undefined)
	definir('AUTH_JWT_SECRET', SEGREDO)
})

afterEach(() => {
	definir('AUTH_JWKS_URL', jwksOriginal)
	definir('AUTH_JWT_SECRET', segredoOriginal)
})

interface Claims {
	sub?: string
	email?: string
	papel?: unknown
	app_metadata?: Record<string, unknown>
	aal?: unknown
}

async function assinar(claims: Claims, opcoes: { expira?: string; segredo?: string } = {}) {
	return new SignJWT({ ...claims } as Record<string, unknown>)
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuedAt()
		.setExpirationTime(opcoes.expira ?? '1h')
		.sign(new TextEncoder().encode(opcoes.segredo ?? SEGREDO))
}

function codigo(error: unknown): string {
	return (error as BaseError).code
}

describe('verifyToken', () => {
	it('devolve o usuário quando o papel vem no topo do payload', async () => {
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR })

		expect(await verifyToken(token)).toEqual({
			id: ID,
			email: 'ana@dwaprova.com.br',
			papel: Papel.CORRETOR,
		})
	})

	it('devolve o usuário quando o papel vem em app_metadata, que é onde o Supabase põe', async () => {
		const token = await assinar({
			sub: ID,
			email: 'ana@dwaprova.com.br',
			app_metadata: { papel: Papel.CORRETOR, provider: 'email' },
		})

		expect((await verifyToken(token)).papel).toBe(Papel.CORRETOR)
	})

	it('prefere o papel do topo quando os dois vêm', async () => {
		const token = await assinar({
			sub: ID,
			email: 'ana@dwaprova.com.br',
			papel: Papel.CORRETOR,
			app_metadata: { papel: Papel.GERENTE },
		})

		expect((await verifyToken(token)).papel).toBe(Papel.CORRETOR)
	})

	it('recusa token assinado com outro segredo', async () => {
		const token = await assinar(
			{ sub: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR },
			{ segredo: 'outro-segredo-com-tamanho-suficiente-para-hmac' },
		)

		const { error } = await tryCatchAsync(() => verifyToken(token))

		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	it('recusa token expirado', async () => {
		const token = await assinar(
			{ sub: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR },
			{ expira: '-1h' },
		)

		const { error } = await tryCatchAsync(() => verifyToken(token))

		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	it('recusa texto que nem é JWT', async () => {
		const { error } = await tryCatchAsync(() => verifyToken('nao-e-um-token'))

		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	it('recusa papel que não existe', async () => {
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br', papel: 'PAPEL_INVALIDO' })

		const { error } = await tryCatchAsync(() => verifyToken(token))

		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	it('recusa papel herdado do prototype de Papel, como toString', async () => {
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br', papel: 'toString' })

		const { error } = await tryCatchAsync(() => verifyToken(token))

		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	it('recusa token sem papel', async () => {
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br' })

		const { error } = await tryCatchAsync(() => verifyToken(token))

		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	/**
	 * A chave `anon` do Supabase é ela mesma um JWT assinado com o mesmo segredo do projeto,
	 * e ela vai no front. O que a barra aqui é não ter `sub`: sem isso não há a quem atribuir
	 * a requisição, e o token de serviço não vira sessão de gente.
	 */
	it('recusa token sem sub, que é o caso da chave anon do Supabase', async () => {
		const token = await assinar({ email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR })

		const { error } = await tryCatchAsync(() => verifyToken(token))

		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	it('recusa token sem e-mail', async () => {
		const token = await assinar({ sub: ID, papel: Papel.CORRETOR })

		const { error } = await tryCatchAsync(() => verifyToken(token))

		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	/**
	 * Configuração faltando é falha de servidor, não token ruim. Se isso virasse
	 * `NAO_AUTENTICADO`, subir a API sem segredo daria 401 em todo mundo — o sintoma que
	 * mais parece "a senha está errada" e menos aponta para a causa.
	 */
	it('erra fora do domínio de autenticação quando não há segredo nem JWKS', async () => {
		definir('AUTH_JWT_SECRET', undefined)
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR })

		const { error } = await tryCatchAsync(() => verifyToken(token))

		expect(codigo(error)).not.toBe('NAO_AUTENTICADO')
		expect((error as Error).message).toContain('AUTH_JWT_SECRET')
	})

	/**
	 * Hub sem admin: a tolerância ao `ADMIN_GERAL` de antes da 0036 saiu uma semana depois do deploy
	 * da fase 2. Toda sessão daquela época já renovou com o papel novo.
	 */
	it('recusa o ADMIN_GERAL de um token antigo', async () => {
		const token = await assinar({ sub: ID, email: 'gerente@dw.com', app_metadata: { papel: 'ADMIN_GERAL' } })
		const { error } = await tryCatchAsync(() => verifyToken(token))
		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	it('recusa ADMIN_IMOVEIS, que não vira Gerente', async () => {
		const token = await assinar({ sub: ID, email: 'x@dw.com', app_metadata: { papel: 'ADMIN_IMOVEIS' } })
		const { error } = await tryCatchAsync(() => verifyToken(token))
		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	/**
	 * Task 59: a sessão aberta antes da 0048 ainda diz `DONO` no `app_metadata` até renovar. Recusar
	 * trancaria o Gerente fora do Hub no dia do deploy.
	 */
	it('aceita o DONO de um token de antes da 0048 como Gerente', async () => {
		const token = await assinar({ sub: ID, email: 'gerente@dw.com', app_metadata: { papel: 'DONO' } })
		expect((await verifyToken(token)).papel).toBe(Papel.GERENTE)
	})

	it('aceita o DONO no topo do payload também', async () => {
		const token = await assinar({ sub: ID, email: 'gerente@dw.com', papel: 'DONO' })
		expect((await verifyToken(token)).papel).toBe(Papel.GERENTE)
	})

	it('aceita GERENTE', async () => {
		const token = await assinar({ sub: ID, email: 'gerente@dw.com', app_metadata: { papel: 'GERENTE' } })
		expect((await verifyToken(token)).papel).toBe(Papel.GERENTE)
	})

	/**
	 * Task 101-F: o nível da sessão (`aal`) é o que diz se o segundo fator foi conferido. O middleware o
	 * usa para recusar o Hub sem 2FA quando `AUTH_EXIGIR_AAL2=true`.
	 */
	it('lê o aal2 da sessão que passou pelo segundo fator', async () => {
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR, aal: 'aal2' })
		expect((await verifyToken(token)).aal).toBe('aal2')
	})

	it('lê o aal1 da sessão só com senha', async () => {
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR, aal: 'aal1' })
		expect((await verifyToken(token)).aal).toBe('aal1')
	})

	it('deixa o aal indefinido quando o token não traz', async () => {
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR })
		expect((await verifyToken(token)).aal).toBeUndefined()
	})

	it('deixa o aal indefinido quando o valor não é um nível conhecido', async () => {
		const token = await assinar({ sub: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR, aal: 'aal3' })
		expect((await verifyToken(token)).aal).toBeUndefined()
	})
})
