import { defineConfig, devices } from '@playwright/test'
import { PORTA_DEFINIDA, PORTAS } from './e2e/portas'

/**
 * Config Playwright — task 14 de
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md.
 *
 * Só `chromium`: é o único browser pré-instalado neste ambiente
 * (`PLAYWRIGHT_BROWSERS_PATH`/`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD`) — firefox e webkit não
 * estão disponíveis, e a task pediu explicitamente para não rodar `playwright install`.
 *
 * `webServer` sobe `next dev` com variáveis de ambiente fixas para o Supabase/API, porque
 * este ambiente não tem um projeto Supabase real nem `packages/api` rodando (ver nota no
 * topo de `e2e/README` / resumo da task). `NEXT_PUBLIC_SUPABASE_URL` aponta para um domínio
 * inexistente de propósito — `obterClienteAuth()` só lança erro se a variável estiver
 * ausente, e o SDK do Supabase não faz nenhuma chamada de rede sozinho ao montar; os poucos
 * fluxos que fazem uma chamada de rede real (login, MFA) são interceptados por
 * `page.route()` nos próprios testes (`e2e/helpers/supabase-mock.ts`) ou, quando reproduzir
 * o formato exato da resposta do Supabase seria frágil demais, deliberadamente não
 * cobertos — ver `e2e/*.spec.ts` para a decisão caso a caso.
 *
 * ## Os dois modos, e por que não dá para rodar tudo de uma vez
 *
 * `EXIGIR_2FA` (`lib/auth/config.ts`) é lida de `process.env.NEXT_PUBLIC_EXIGIR_2FA` no bundle
 * do client, então vale para o servidor inteiro — não dá para ligá-la por teste. E o Next 16
 * recusa um segundo `next dev` no mesmo diretório, então também não dá para subir dois
 * servidores, um por modo, em paralelo. Sobra escolher o conjunto de testes pelo modo:
 *
 * - `bun run test:e2e` — a flag desligada, como em produção desde o commit 5434da6. Os testes
 *   marcados `@2fa` ficam de fora: eles afirmam o enroll e o desafio de TOTP, que não
 *   acontecem nesse modo, e reprovariam por descrever um produto que hoje não existe.
 * - `bun run test:e2e:2fa` — a flag ligada. Roda só os `@2fa`, porque o caminho sem segundo
 *   fator (`sair.spec.ts`, que entra no Hub direto do login) é justamente o que some quando
 *   ela liga.
 *
 * Nenhum dos dois cobre o outro; juntos cobrem os dois produtos que a flag descreve. O CI roda os dois
 * (`site:test-e2e` e `test:e2e:2fa` em `.github/workflows/ci.yml`), sem `PLAYWRIGHT_PORT`.
 *
 * ## A porta
 *
 * `PLAYWRIGHT_PORT` (padrão 3100, `e2e/portas.ts`) muda a porta do site. Com ela definida o servidor nunca é
 * reaproveitado: uma porta tomada falha alto, em vez de testar o `next dev` de outra worktree (em 18/10 o e2e de uma
 * PR rodou contra o servidor de outra; task 103). Uma frente por porta, de 10 em 10 (3150, 3160…): o celular usa a
 * porta + 2. A API de mentira fica na 3101 em todas: nada escuta nela, o `page.route` intercepta no navegador. O
 * percurso e o api-real têm portas fixas e não precisam dela: rodam em fila pela trava da 5437 (`../app/e2e/rodar.ts`).
 *
 * `baseURL`/`webServer.url` usam `localhost`, não `127.0.0.1`: o Next 16 com Turbopack
 * bloqueia recursos de dev (`/_next/hmr` e, na prática, a hidratação inteira do client) para
 * origens fora de `allowedDevOrigins`, e `127.0.0.1` não bate com `localhost` para esse
 * efeito — a página carrega (SSR), mas nenhum componente cliente chega a hidratar (nenhum
 * `useEffect` roda). Confirmado depurando com um script Playwright avulso comparando
 * `http://127.0.0.1:3100` (quebrado) com `http://localhost:3100` (funciona).
 */
/** Com a flag ligada rodamos só os `@2fa`; sem ela, todo o resto. Ver o cabeçalho. */
const COM_2FA = process.env.NEXT_PUBLIC_EXIGIR_2FA === 'true'

export default defineConfig({
	testDir: './e2e',
	// as páginas públicas não entram nos `@2fa`
	globalSetup: COM_2FA ? undefined : './e2e/prepararImagens.ts',
	// só os specs: o `portas.test.ts` é do `bun test`
	testMatch: '**/*.spec.ts',
	// as stories no celular têm config própria (`playwright.celular.config.ts`), sem o `next dev`;
	// o percurso da reunião sobe a API de verdade e um banco semeado: também tem config própria
	// (`playwright.percurso.config.ts`). Aqui, sem API na 3101, ele reprovaria o `test-e2e` do CI. A bateria
	// de `e2e/api-real/` (task 102.3) também: ela sobe a API e o build de produção (`playwright.api-real.config.ts`).
	testIgnore: [
		'storybook/**',
		'api-real/**',
		'percurso-da-reuniao.spec.ts',
		'percurso-com-correcoes.spec.ts',
	],
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	workers: process.env.CI ? 1 : undefined,
	reporter: [['list']],
	timeout: 30_000,
	...(COM_2FA ? { grep: /@2fa/ } : { grepInvert: /@2fa/ }),

	use: {
		baseURL: `http://localhost:${PORTAS.site}`,
		trace: 'retain-on-failure',
	},

	projects: [
		{
			name: 'chromium',
			use: {
				...devices['Desktop Chrome'],
				...(process.env.PLAYWRIGHT_CHANNEL === 'chrome' ? { channel: 'chrome' as const } : {}),
			},
		},
	],

	webServer: {
		command: `bun x next dev --port ${PORTAS.site}`,
		url: `http://localhost:${PORTAS.site}`,
		reuseExistingServer: PORTA_DEFINIDA ? false : !process.env.CI,
		timeout: 120_000,
		env: {
			NEXT_PUBLIC_SUPABASE_URL: 'https://fake-project.supabase.co',
			NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fake-anon-key-para-e2e',
			NEXT_PUBLIC_API_URL: 'http://localhost:3101',
			NEXT_PUBLIC_SITE_URL: `http://localhost:${PORTAS.site}`,
			// a página de captura (task 61) é desligada por padrão; o `e2e/captura.spec.ts` a testa ligada
			CAPTURA_LIGADA: 'true',
			// Falso e interceptado em campanha.spec.ts: nenhum evento vai à Meta nos testes.
			META_PIXEL_ID: '123456789012345',
			META_PIXEL_TESTE: 'true',
			...(COM_2FA ? { NEXT_PUBLIC_EXIGIR_2FA: 'true' } : {}),
		},
	},
})
