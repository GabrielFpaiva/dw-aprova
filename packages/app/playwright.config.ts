import { defineConfig, devices } from '@playwright/test'
import { BANCO_DO_E2E, PORTAS } from './e2e/portas'

/**
 * O e2e do app contra a API de verdade (`api-percurso.ts`, com o e-mail de mentira e o leitor do código) no banco
 * local semeado pelo `seed-app.ts`. Rode por `bun run test:e2e`, que toma a trava do 5437. Portas por
 * `APP_E2E_PORTA_BASE` (app, API, Supabase de mentira, leitor do código): nunca reaproveita servidor de outro worktree.
 */
export default defineConfig({
	testDir: './e2e',
	// só os specs: o `trava.test.ts` é do `bun test`
	testMatch: '**/*.spec.ts',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	timeout: 60_000,
	use: { baseURL: `http://localhost:${PORTAS.app}`, trace: 'retain-on-failure', ...devices['Pixel 7'] },
	webServer: [
		{
			command: 'bun scripts/seed-app.ts && bun scripts/api-percurso.ts',
			cwd: '../api',
			url: `http://localhost:${PORTAS.api}/health`,
			reuseExistingServer: false,
			timeout: 120_000,
			env: {
				DATABASE_URL: BANCO_DO_E2E,
				PORT: String(PORTAS.api),
				PORTA_SUPABASE_LOCAL: String(PORTAS.supabase),
				PORTA_DO_LEITOR_DE_CODIGO: String(PORTAS.leitor),
				CORS_ORIGINS: `http://localhost:${PORTAS.app}`,
				APP_DO_CLIENTE_ABERTO: 'true',
				// só aqui: o e2e passa de 10 pedidos por minuto nas rotas da identificação (I1)
				RATE_LIMIT_MAX_REQUISICOES: '1000',
				// a identidade de mentira, desligada: o e2e da identidade a liga pelo leitor (frente 4)
				PROVA_DE_VIDA_MOCK: '1',
			},
		},
		{
			command: `bun x vite --port ${PORTAS.app} --strictPort`,
			url: `http://localhost:${PORTAS.app}`,
			reuseExistingServer: false,
			env: {
				VITE_API_URL: `http://localhost:${PORTAS.api}`,
				VITE_SITE_URL: 'http://localhost:3000',
				// a Human de mentira de `window.__conferidorDeMentira` (`e2e/apoio.ts`, task 29)
				VITE_CONFERIDOR_DE_MENTIRA: 'true',
			},
		},
	],
})
