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
 * `CORS_ORIGINS` (`http://localhost:3200`), `SENHA_DO_PERCURSO`. Segredos (`AUTH_JWT_SECRET`,
 * `CLIENTE_TOKEN_SECRET`) e destinos externos são impostos por `percurso/ambiente.ts`, nunca herdados.
 */
import 'reflect-metadata'
import { prepararAmbienteDoPercurso } from './percurso/ambiente'
import { exigirBancoLocal } from './percurso/bancoLocal'
import { SEGREDO_JWT_DO_PERCURSO, SENHA_DO_PERCURSO } from './percurso/contas'
import { subirSupabaseLocal } from './percurso/supabase-local'

exigirBancoLocal()

const portaSupabase = Number(process.env.PORTA_SUPABASE_LOCAL ?? 3202)
prepararAmbienteDoPercurso(process.env, portaSupabase)

// Depois das variáveis: `src/index.ts` e o cliente do banco leem o ambiente ao carregar.
const { pool } = await import('@shared/db/drizzle/client')
subirSupabaseLocal({
	porta: portaSupabase,
	segredoJwt: SEGREDO_JWT_DO_PERCURSO,
	senha: process.env.SENHA_DO_PERCURSO ?? SENHA_DO_PERCURSO,
	// Sem filtro de `ativo`: o Auth real não o conhece (o DesativarUsuario não mexe no Supabase Auth). Quem está
	// desativado entra, e a API responde 403 CONTA_DESATIVADA.
	async buscarConta(email) {
		const { rows } = await pool.query<{ id: string; papel: string }>(
			'select id, papel from usuario where lower(email) = lower($1)',
			[email],
		)
		return rows[0] ?? null
	},
	// O aceite do convite cria a conta no Auth; aqui, a linha em `auth.users` que a FK de `usuario` pede.
	async criarConta(email) {
		const { rows } = await pool.query('select 1 from usuario where lower(email) = lower($1)', [email])
		if (rows.length > 0) return null
		const id = crypto.randomUUID()
		const temAuth = await pool.query(`select to_regclass('auth.users') is not null as existe`)
		if (temAuth.rows[0]?.existe) await pool.query('insert into auth.users (id) values ($1)', [id])
		return id
	},
})
console.log(`supabase local ouvindo em http://localhost:${portaSupabase}`)

await import('../src/index')

const { container } = await import('tsyringe-neo')
const { EmailProvider, MockEmailProvider } = await import('@shared/email')
// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
container.registerSingleton(EmailProvider as any, MockEmailProvider)

/**
 * Só para o e2e do app (task 29, frente 4, plano P1), e só com `PROVA_DE_VIDA_MOCK=1`: a Didit de mentira no lugar da
 * porta, **desligada** (`configurado = false`), para o e2e da frente 3 seguir vendo o explorar com a faixa. O e2e da
 * identidade liga pelo leitor (`POST /prova-de-vida`). Os usecases resolvem a porta a cada pedido (o `Router`), e o
 * `src/index.ts` não resolve nenhum no boot: o registro vale desde o primeiro pedido.
 */
const { MockProvaDeVidaProvider, ProvaDeVidaProvider } = await import('@shared/provaDeVida')
const provaDeVida = new MockProvaDeVidaProvider()
if (process.env.PROVA_DE_VIDA_MOCK === '1') {
	provaDeVida.configurado = false
	// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
	container.registerInstance(ProvaDeVidaProvider as any, provaDeVida)
}

/**
 * Só para o e2e do app (task 29, frente 3), e só com `PORTA_DO_LEITOR_DE_CODIGO`: um servidor em 127.0.0.1 que lê o
 * que o `MockEmailProvider` mandou (o envio não sai para a internet) e o corretor com que o cliente nasceu (o e2e
 * do link, C1). Este script já recusa banco que não seja local.
 *
 * - `GET /codigo?para=<email>&depois=<n>` → `{ codigo, total }`: o código do e-mail de número `n + 1` para aquele
 *   endereço (`depois` ausente = o último). O teste lê o `total` antes de pedir o código e espera um novo depois
 *   dele, para nunca ler o código de um envio anterior (I1).
 * - `GET /corretor-do-cliente?cpf=<cpf>` → `{ corretorId }`.
 * - `GET /cliente?cpf=<cpf>` → `{ id }`: o cliente que nasceu pelo app, para o e2e revisar a pré-aprovação pelo Hub
 *   (frente 4, PR F2).
 * - `POST /prova-de-vida?configurado=true|false&cenario=<CENARIO>`: liga ou desliga a Didit de mentira (só com
 *   `PROVA_DE_VIDA_MOCK=1`) e troca o cenário (frente 4).
 */
const portaDoLeitor = process.env.PORTA_DO_LEITOR_DE_CODIGO
if (portaDoLeitor) {
	const email = container.resolve(EmailProvider as never) as InstanceType<typeof MockEmailProvider>
	Bun.serve({
		port: Number(portaDoLeitor),
		hostname: '127.0.0.1',
		async fetch(req) {
			const url = new URL(req.url)
			// a Didit de mentira do e2e da identidade: ligada ou não, e o cenário da próxima decisão
			if (url.pathname === '/prova-de-vida' && req.method === 'POST') {
				provaDeVida.configurado = url.searchParams.get('configurado') === 'true'
				const cenario = url.searchParams.get('cenario')
				if (cenario) provaDeVida.cenario = cenario as typeof provaDeVida.cenario
				return Response.json({ configurado: provaDeVida.configurado, cenario: provaDeVida.cenario })
			}
			if (url.pathname === '/cliente') {
				const { rows } = await pool.query<{ id: string }>('select id from cliente where cpf = $1', [
					url.searchParams.get('cpf'),
				])
				return Response.json({ id: rows[0]?.id ?? null })
			}
			if (url.pathname === '/corretor-do-cliente') {
				const { rows } = await pool.query<{ corretor_id: string | null }>(
					'select corretor_id from cliente where cpf = $1',
					[url.searchParams.get('cpf')],
				)
				return Response.json({ corretorId: rows[0]?.corretor_id ?? null })
			}
			const para = url.searchParams.get('para')
			const doDestino = email.enviados.filter(e => e.para === para)
			const depois = url.searchParams.get('depois')
			const envio = depois === null ? doDestino.at(-1) : doDestino[Number(depois)]
			const codigo = /(\d{6})/.exec(envio?.html ?? '')?.[1] ?? null
			return Response.json({ codigo, total: doDestino.length })
		},
	})
	console.log(`leitor de código ouvindo em http://127.0.0.1:${portaDoLeitor}`)
}
