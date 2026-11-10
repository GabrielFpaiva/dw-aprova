import { defineConfig, devices } from '@playwright/test'
import { PORTAS } from './e2e/portas'

/**
 * Celular e telas estreitas (frente N2 da supertask de 29/09): as stories das telas do percurso
 * da reunião, no Storybook estático, a 390 e 768 px. Separado do `playwright.config.ts` porque não
 * sobe o `next dev`: as stories têm dado fixo e não precisam de sessão nem de API simulada.
 *
 * `bun run test:e2e:celular`. O `webServer` refaz o build do Storybook (~20 s) antes de servir,
 * para o teste nunca medir um CSS velho. Porta: `PLAYWRIGHT_PORT` + 2 (padrão 3102), ver `playwright.config.ts`. Com `PLAYWRIGHT_CHANNEL=chrome`, usa o Chrome do sistema, como a config principal.
 */
export default defineConfig({
	testDir: './e2e/storybook',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	reporter: [['list']],
	timeout: 120_000,

	use: {
		baseURL: `http://localhost:${PORTAS.storybook}`,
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
		command: `bun run storybook:build && bun scripts/servirStorybook.ts ${PORTAS.storybook}`,
		url: `http://localhost:${PORTAS.storybook}/index.json`,
		reuseExistingServer: false,
		timeout: 180_000,
	},
})
