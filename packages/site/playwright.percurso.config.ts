import { defineConfig, devices } from '@playwright/test'

/**
 * Config do percurso da reunião (`e2e/percurso-da-reuniao.spec.ts`), separada da
 * `playwright.config.ts` porque aqui nada é mockado: o site fala com a API **de verdade**, num banco
 * local semeado a cada rodada. Como rodar e o que é simulado: `e2e/README-percurso.md`.
 *
 * Portas próprias (3200 site, 3201 API, 3202 Supabase de mentira), para não disputar com o `next dev`
 * da config principal (3100). `reuseExistingServer: false`: reaproveitar uma API já no ar pularia a
 * semente, e o percurso cadastra um CPF fixo.
 */
const DATABASE_URL =
	process.env.PERCURSO_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5437/postgres'
const SITE = 'http://localhost:3200'
const API = 'http://localhost:3201'
const SUPABASE = 'http://localhost:3202'

export default defineConfig({
	testDir: './e2e',
	// task 50: a devolução e a inconformidade vão num spec à parte, na mesma semente e no mesmo ambiente
	testMatch: ['percurso-da-reuniao.spec.ts', 'percurso-com-correcoes.spec.ts'],
	fullyParallel: false,
	workers: 1,
	retries: 0,
	reporter: [['list']],
	// o percurso inteiro é um teste por passo, em série, com o `next dev` compilando cada tela na primeira vez
	timeout: 90_000,
	expect: { timeout: 15_000 },

	use: {
		baseURL: SITE,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
	},

	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

	webServer: [
		{
			// A semente apaga e recria o ponto de partida; a API sobe logo depois, com o Supabase de mentira.
			command: 'bun scripts/seed-percurso.ts && bun scripts/api-percurso.ts',
			cwd: '../api',
			url: `${API}/equipe/me`,
			reuseExistingServer: false,
			timeout: 60_000,
			stdout: 'pipe',
			env: {
				DATABASE_URL,
				PORT: '3201',
				PORTA_SUPABASE_LOCAL: '3202',
				CORS_ORIGINS: SITE,
			},
		},
		{
			command: 'bun x next dev --port 3200',
			url: SITE,
			reuseExistingServer: false,
			timeout: 180_000,
			env: {
				NEXT_PUBLIC_SUPABASE_URL: SUPABASE,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-do-supabase-local',
				NEXT_PUBLIC_API_URL: API,
				NEXT_PUBLIC_SITE_URL: SITE,
			},
		},
	],
})
