/**
 * Sobe a API **de verdade** (o `src/index.ts`, com o registry `real`) para o E2E do percurso da
 * reunião (`packages/site/e2e/percurso-da-reuniao.spec.ts`), numa máquina sem Supabase.
 *
 * O que muda em relação a produção, e só isto:
 * - `SUPABASE_URL` aponta para o Supabase de mentira de `percurso/supabase-local.ts`, que este
 *   processo sobe ao lado (Auth por senha + Storage na memória). O `SupabaseDocumentoStorage` e o
 *   `SupabaseContasDeAcesso` de produção rodam sem saber disso.
 * - O `EmailProvider` vira o `MockEmailProvider`, registrado por cima do Resend depois do boot: o
 *   percurso gera notificação a cada passo, e nenhuma pode sair para a internet.
 *
 * Tudo o mais — Drizzle, o `verifyToken` com `AUTH_JWT_SECRET`, o leitor de PDF, o carimbador — é o
 * código de produção.
 *
 * **Só banco local.** O `.env` da raiz aponta para o remoto; este script não lê `.env` nenhum (rode
 * de dentro de `packages/api`) e recusa `DATABASE_URL` que não seja `localhost`/`127.0.0.1`.
 *
 * Uso, de dentro de `packages/api`:
 *   DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/dw_a1' bun scripts/api-percurso.ts
 *
 * Variáveis (todas com padrão, menos `DATABASE_URL`): `PORT` (3201), `PORTA_SUPABASE_LOCAL` (3202),
 * `CORS_ORIGINS` (`http://localhost:3200`), `AUTH_JWT_SECRET`, `SENHA_DO_PERCURSO`.
 */
import 'reflect-metadata'
import { exigirBancoLocal } from './percurso/bancoLocal'
import { SEGREDO_JWT_DO_PERCURSO, SENHA_DO_PERCURSO } from './percurso/contas'
import { subirSupabaseLocal } from './percurso/supabase-local'

exigirBancoLocal()

const portaSupabase = Number(process.env.PORTA_SUPABASE_LOCAL ?? 3202)
process.env.PORT ??= '3201'
process.env.CORS_ORIGINS ??= 'http://localhost:3200'
process.env.AUTH_JWT_SECRET ??= SEGREDO_JWT_DO_PERCURSO
process.env.CLIENTE_TOKEN_SECRET ??= 'segredo-do-token-de-cliente-do-percurso-local'
process.env.SUPABASE_URL = `http://localhost:${portaSupabase}`
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-do-supabase-local'
process.env.SUPABASE_BUCKET_DOCUMENTOS ??= 'documentos'
process.env.HUB_URL ??= `${process.env.CORS_ORIGINS.split(',')[0]}/dwhub`
// O Resend exige as duas no construtor; o mock registrado abaixo é que atende.
process.env.RESEND_API_KEY = 'nao-usada'
process.env.RESEND_FROM_EMAIL = 'percurso@localhost'
delete process.env.AUTH_JWKS_URL
delete process.env.SERASA_CLIENT_ID
delete process.env.FCM_SERVICE_ACCOUNT

// Depois das variáveis: `src/index.ts` e o cliente do banco leem o ambiente ao carregar.
const { pool } = await import('@shared/db/drizzle/client')
const segredo = process.env.AUTH_JWT_SECRET
subirSupabaseLocal({
	porta: portaSupabase,
	segredoJwt: segredo,
	senha: process.env.SENHA_DO_PERCURSO ?? SENHA_DO_PERCURSO,
	async buscarConta(email) {
		const { rows } = await pool.query<{ id: string; papel: string }>(
			'select id, papel from usuario where lower(email) = lower($1) and ativo',
			[email],
		)
		return rows[0] ?? null
	},
})
console.log(`supabase local ouvindo em http://localhost:${portaSupabase}`)

await import('../src/index')

const { container } = await import('tsyringe-neo')
const { EmailProvider, MockEmailProvider } = await import('@shared/email')
// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
container.registerSingleton(EmailProvider as any, MockEmailProvider)
