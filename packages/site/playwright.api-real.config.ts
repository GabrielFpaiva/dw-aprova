import { defineConfig, devices } from '@playwright/test'

/**
 * A bateria contra a API de verdade (task 102.3, que trouxe a lapada 2 da auditoria de 18/10): os dois percursos
 * e os testes de `e2e/api-real/`, no ambiente do percurso (`e2e/README-percurso.md`), com o site em build de
 * produção (portas 3400/3401/3402). Cada rodada sobe a semente do zero. `bun run test:api-real` faz o build e roda
 * percursos, desvios e isolamento; `API_REAL_SEM_BUILD=1` reaproveita o último build (as rodadas em seguida).
 *
 * `DISPOSITIVO` escolhe o navegador: `chrome` (padrão), `safari` (WebKit de mesa), `iphone` (WebKit, iPhone 14)
 * ou `android` (Chromium, Pixel 7). No celular, os percursos abrem o menu ☰ quando o link não está à vista
 * (`pelaGaveta`). `TESTES` escolhe os grupos (vírgula), ex. `percurso,isolamento`; `volume` mede as telas com
 * 600 clientes e sobe a semente dele.
 */
const DATABASE_URL =
	process.env.PERCURSO_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5437/postgres'
const SITE = 'http://localhost:3400'
const API = 'http://localhost:3401'
/** O build de produção leva as `NEXT_PUBLIC_*` deste ambiente: a API e o Supabase de mentira. */
const PUBLICAS = {
	NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:3402',
	NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-do-supabase-local',
	NEXT_PUBLIC_API_URL: API,
	NEXT_PUBLIC_SITE_URL: SITE,
}
const comBuild = process.env.API_REAL_SEM_BUILD !== '1'

const DISPOSITIVOS = {
	chrome: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
	safari: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
	iphone: devices['iPhone 14'],
	android: devices['Pixel 7'],
} as const
const dispositivo = (process.env.DISPOSITIVO ?? 'chrome') as keyof typeof DISPOSITIVOS

/**
 * No celular, o padrão são só os percursos, que abrem a gaveta (`pelaGaveta`); os desvios e o isolamento clicam
 * na navbar de mesa e rodam no Chrome e no Safari (a cobertura da lapada de 18/10).
 */
const noCelular = dispositivo === 'iphone' || dispositivo === 'android'
const grupos = (process.env.TESTES ?? (noCelular ? 'percurso' : 'percurso,desvios,isolamento'))
	.split(',')
	.map(t => t.trim())
const PERCURSOS = ['percurso-da-reuniao.spec.ts', 'percurso-com-correcoes.spec.ts']
const sementes = ['bun scripts/seed-percurso.ts', 'bun scripts/auditoria/seed-lapada.ts']
if (grupos.includes('volume')) sementes.push('bun scripts/auditoria/seed-volume.ts')

/**
 * A ordem é explícita, por projetos que dependem um do outro: **percursos → isolamento → desvios**. Sem o prefixo
 * `zz-` da lapada, `api-real/` viria antes dos percursos em ordem alfabética, e os dois leem a venda que eles
 * deixam (a Ana Paula Percurso entregue, o Bruno Correção em conformidade). E os desvios mexem nas contas que o
 * isolamento usa (o 4 desativa o Bruno, o 5 troca o papel da Carla): vêm por último. Pedir um deles em `TESTES`
 * roda os percursos antes. O volume e a esteira são avulsos.
 */
const use = DISPOSITIVOS[dispositivo]
const nome = (grupo: string) => `${dispositivo} · ${grupo}`
const precisaDosPercursos = ['percurso', 'isolamento', 'desvios'].some(g => grupos.includes(g))
const projetos = [
	...(precisaDosPercursos ? [{ name: nome('percursos'), testMatch: PERCURSOS, use }] : []),
	...(grupos.includes('isolamento')
		? [
				{
					name: nome('isolamento'),
					testMatch: ['api-real/isolamento.spec.ts'],
					dependencies: [nome('percursos')],
					use,
				},
			]
		: []),
	...(grupos.includes('desvios')
		? [
				{
					name: nome('desvios'),
					testMatch: ['api-real/desvios.spec.ts'],
					dependencies: [grupos.includes('isolamento') ? nome('isolamento') : nome('percursos')],
					use,
				},
			]
		: []),
	...(grupos.includes('volume')
		? [{ name: nome('volume'), testMatch: ['api-real/volume.spec.ts'], use }]
		: []),
	...(grupos.includes('esteira')
		? [{ name: nome('esteira'), testMatch: ['api-real/esteira.spec.ts'], use }]
		: []),
]

export default defineConfig({
	testDir: './e2e',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	reporter: [['list']],
	timeout: 120_000,
	expect: { timeout: 15_000 },
	outputDir: `test-results/api-real-${dispositivo}`,
	use: { baseURL: SITE, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
	projects: projetos,
	webServer: [
		{
			// `percurso/ambiente.ts` põe o `HUB_URL` como a origem do site (task 102.1): o convite sai em `/dwhub/convite/…`.
			command: [...sementes, 'bun scripts/api-percurso.ts'].join(' && '),
			cwd: '../api',
			url: `${API}/equipe/me`,
			reuseExistingServer: false,
			timeout: 60_000,
			stdout: 'pipe',
			env: { DATABASE_URL, PORT: '3401', PORTA_SUPABASE_LOCAL: '3402', CORS_ORIGINS: SITE },
		},
		{
			command: `${comBuild ? 'bun x next build && ' : ''}bun x next start --port 3400`,
			url: SITE,
			reuseExistingServer: false,
			timeout: comBuild ? 600_000 : 120_000,
			env: { ...PUBLICAS, CAPTURA_LIGADA: 'true', NEXT_TELEMETRY_DISABLED: '1' },
		},
	],
})
