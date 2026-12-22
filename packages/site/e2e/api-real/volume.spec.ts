import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { CORRETOR, SENHA } from '../percurso/comum'

/**
 * Volume (task 102.3; nasceu na lapada 2 da auditoria, 18/10). Com `seed-volume.ts` (600 clientes, 500 leads, 300 interesses), mede quanto cada
 * lista do Hub leva para aparecer e quanto a API leva para responder a leitura dela. Limite de bom uso: a tela
 * pronta em até 3 s e a leitura da API em até 1,5 s, no build de produção e no banco local.
 * Resultado em `AUDITORIA_SAIDA/volume.json`; o teste falha se alguma tela passar de 3 s ou
 * alguma leitura da API passar de 1,5 s.
 */
const SAIDA = process.env.AUDITORIA_SAIDA ?? join(__dirname, '..', '..', 'test-results', 'auditoria')
const GERENTE = 'gerente.percurso@dwaprova.dev'
const LIMITE_DA_TELA = 3000
const LIMITE_DA_API = 1500

type Medida = {
	quem: string
	tela: string
	prontaEmMs: number
	api: { url: string; ms: number; status: number }[]
}
const medidas: Medida[] = []

async function entrar(browser: Browser, email: string): Promise<Page> {
	const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill(email)
	await page.getByLabel('Senha').fill(SENHA)
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await page.waitForURL(u => !u.pathname.startsWith('/dwhub/login'), { timeout: 30_000 })
	await page.waitForLoadState('networkidle').catch(() => {})
	return page
}

/** Abre a tela e espera a lista: uma linha de tabela, um item ou o texto de vazio. */
async function medir(page: Page, quem: string, tela: string) {
	const api: Medida['api'] = []
	const inicioDe = new Map<string, number>()
	const aoPedir = (r: { url(): string }) => {
		if (r.url().includes(':3401/')) inicioDe.set(r.url(), Date.now())
	}
	const aoResponder = (r: { url(): string; status(): number }) => {
		const inicio = inicioDe.get(r.url())
		if (inicio)
			api.push({
				url: r.url().replace('http://localhost:3401', ''),
				ms: Date.now() - inicio,
				status: r.status(),
			})
	}
	page.on('request', aoPedir)
	page.on('response', aoResponder)
	const inicio = Date.now()
	await page.goto(tela)
	// Pronta: as leituras da API acabaram (rede parada) e o título da tela está à vista.
	await page.waitForLoadState('networkidle', { timeout: 20_000 })
	await page.locator('h1').first().waitFor({ state: 'visible', timeout: 20_000 })
	const prontaEmMs = Date.now() - inicio
	page.off('request', aoPedir)
	page.off('response', aoResponder)
	medidas.push({ quem, tela, prontaEmMs, api })
}

test('as listas do Hub com centenas de registros', async ({ browser }) => {
	test.setTimeout(5 * 60_000)
	const gerente = await entrar(browser, GERENTE)
	for (const tela of [
		'/dwhub',
		'/dwhub/clientes',
		'/dwhub/leads',
		'/dwhub/leads/lista',
		'/dwhub/financiamentos',
		'/dwhub/equipe',
		'/dwhub/auditoria',
	])
		await medir(gerente, 'Gerente', tela)

	const marcos = await entrar(browser, CORRETOR.email)
	for (const tela of ['/dwhub', '/dwhub/clientes', '/dwhub/leads', '/dwhub/interesses'])
		await medir(marcos, 'Corretor (300 clientes)', tela)

	// Busca global: da digitação ao primeiro resultado dela. Dentro da lista da busca: a carteira da tela já mostra
	// "Larissa" na primeira página, e a espera resolvia nela sem medir busca nenhuma (review da task 102).
	const busca = gerente.getByRole('combobox').or(gerente.getByRole('searchbox')).first()
	await gerente.goto('/dwhub/clientes')
	const inicio = Date.now()
	await busca.fill('Larissa')
	await gerente
		.getByRole('listbox', { name: 'Resultados da busca' })
		.getByText(/Larissa/)
		.first()
		.waitFor({ state: 'visible', timeout: 20_000 })
	medidas.push({ quem: 'Gerente', tela: 'busca global "Larissa"', prontaEmMs: Date.now() - inicio, api: [] })

	mkdirSync(SAIDA, { recursive: true })
	writeFileSync(join(SAIDA, 'volume.json'), JSON.stringify(medidas, null, 2))
	const lentas = medidas.filter(m => m.prontaEmMs > LIMITE_DA_TELA)
	expect(lentas, `telas acima de ${LIMITE_DA_TELA} ms: ${JSON.stringify(lentas, null, 2)}`).toEqual([])
	// o limite da API também vale, não só o da tela (review da #298)
	const apisLentas = medidas.flatMap(m =>
		m.api.filter(a => a.ms > LIMITE_DA_API).map(a => ({ ...a, tela: m.tela })),
	)
	expect(apisLentas, `chamadas acima de ${LIMITE_DA_API} ms: ${JSON.stringify(apisLentas, null, 2)}`).toEqual(
		[],
	)
})
