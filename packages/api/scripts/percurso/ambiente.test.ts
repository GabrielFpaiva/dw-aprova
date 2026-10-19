import { describe, expect, it } from 'bun:test'
import { prepararAmbienteDoPercurso } from './ambiente'
import { SEGREDO_JWT_DO_PERCURSO } from './contas'

/** O que o `.env` da raiz traz quando o percurso sobe pelo `nx` ou pelo `bun` na raiz. */
const DO_ENV_DA_RAIZ = {
	DATABASE_URL: 'postgres://postgres:postgres@127.0.0.1:5437/dw_a1',
	AUTH_JWT_SECRET: 'segredo-do-projeto-supabase-remoto',
	AUTH_JWKS_URL: 'https://abc.supabase.co/auth/v1/.well-known/jwks.json',
	CLIENTE_TOKEN_SECRET: 'segredo-de-cliente-do-remoto',
	SUPABASE_URL: 'https://abc.supabase.co',
	SUPABASE_SERVICE_ROLE_KEY: 'service-role-do-remoto',
	RESEND_API_KEY: 're_de_verdade',
	RESEND_FROM_EMAIL: 'contato@dwaprova.com.br',
	SERASA_CLIENT_ID: 'serasa',
	FCM_SERVICE_ACCOUNT: '{}',
}

describe('prepararAmbienteDoPercurso', () => {
	// O Supabase de mentira assina sessão para quem pedir (senha fixa, refresh sem senha). Com o
	// segredo herdado do ambiente, ele emitiria JWT que o projeto remoto aceita.
	it('assina sempre com o segredo do percurso, nunca com o que veio do ambiente', () => {
		const env: Record<string, string | undefined> = { ...DO_ENV_DA_RAIZ }
		prepararAmbienteDoPercurso(env, 3202)
		expect(env.AUTH_JWT_SECRET).toBe(SEGREDO_JWT_DO_PERCURSO)
		expect(env.CLIENTE_TOKEN_SECRET).not.toBe(DO_ENV_DA_RAIZ.CLIENTE_TOKEN_SECRET)
		expect(env.AUTH_JWKS_URL).toBeUndefined()
	})

	it('nada aponta para serviço de fora', () => {
		const env: Record<string, string | undefined> = { ...DO_ENV_DA_RAIZ }
		prepararAmbienteDoPercurso(env, 3202)
		expect(env.SUPABASE_URL).toBe('http://localhost:3202')
		expect(env.SUPABASE_SERVICE_ROLE_KEY).not.toBe(DO_ENV_DA_RAIZ.SUPABASE_SERVICE_ROLE_KEY)
		expect(env.RESEND_API_KEY).toBe('nao-usada')
		expect(env.SERASA_CLIENT_ID).toBeUndefined()
		expect(env.FCM_SERVICE_ACCOUNT).toBeUndefined()
	})

	it('mantém porta e origem escolhidas por quem chamou', () => {
		const env: Record<string, string | undefined> = { PORT: '4000', CORS_ORIGINS: 'http://localhost:4001' }
		prepararAmbienteDoPercurso(env, 3202)
		expect(env.PORT).toBe('4000')
		// task 102.1: só a origem; quem monta o link põe o `/dwhub` (com ele aqui, o convite ia a `/dwhub/dwhub/…`)
		expect(env.HUB_URL).toBe('http://localhost:4001')
	})
})
