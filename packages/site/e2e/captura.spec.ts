import { devices, expect, type Page, type Route, test } from '@playwright/test'
import { CONVERSA_DA_CAPTURA, MENSAGEM_DA_CAPTURA, MENSAGEM_DO_RESULTADO } from '../lib/captura'

/**
 * Task 61 · a página de captura (`/contato`): lê a UTM, pede nome e WhatsApp, manda
 * `POST /leads/captura` (task 60) e leva ao `wa.me` da DW.
 *
 * A página só existe com `CAPTURA_LIGADA=true`, que o `playwright.config.ts` liga. `packages/api` não
 * roda aqui: a API falsa guarda o que o POST recebeu. O que a API faz com ele (origem, DDI, limite) é
 * de `CapturarLead.test.ts` e `Lead.http.test.ts`; que as duas validam o telefone igual é do
 * `lib/captura.test.ts`.
 */

const API = 'http://localhost:3101'

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'content-type',
	'access-control-allow-methods': 'POST, OPTIONS',
}

type Resposta = { status: number; demoraMs?: number } | 'cair'

async function montar(page: Page, resposta: Resposta = { status: 201 }) {
	const estado = { posts: [] as Record<string, string>[], resposta }
	await page.route(`${API}/leads/captura`, async (route: Route) => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		estado.posts.push(req.postDataJSON())
		const r = estado.resposta
		if (r === 'cair') return route.abort('internetdisconnected')
		if (r.demoraMs) await new Promise(resolve => setTimeout(resolve, r.demoraMs))
		return route.fulfill({
			status: r.status,
			headers: CORS,
			contentType: 'application/json',
			body: JSON.stringify(r.status === 201 ? { recebido: true } : { code: 'X' }),
		})
	})
	// o WhatsApp de verdade fica fora do teste: basta saber que a página foi para lá
	await page.route('https://wa.me/**', route =>
		route.fulfill({ contentType: 'text/html', body: '<p>wa</p>' }),
	)
	return estado
}

const nome = (page: Page) => page.getByLabel('Seu nome')
const whatsapp = (page: Page) => page.getByLabel('WhatsApp com DDD')
const continuar = (page: Page) => page.getByRole('button', { name: 'Continuar no WhatsApp' })

async function preencher(page: Page, valores = { nome: 'Ana Paula', whatsapp: '83998765432' }) {
	await expect(continuar(page)).toBeEnabled()
	await nome(page).fill(valores.nome)
	await whatsapp(page).fill(valores.whatsapp)
}

test('grava o lead com a origem da UTM e abre o WhatsApp da DW sem dado da pessoa', async ({
	page,
	baseURL,
}) => {
	const api = await montar(page)
	const endereco =
		'/contato?utm_source=instagram&utm_campaign=lancamento-out&utm_content=video-1&corretor=ana01'
	await page.goto(endereco)
	await preencher(page, { nome: '  Ana Paula ', whatsapp: '+55 83 99876-5432' })
	await expect(whatsapp(page)).toHaveValue('(83) 9 9876-5432')
	await continuar(page).click()

	await page.waitForURL(url => url.hostname === 'wa.me')
	expect(page.url()).toBe(CONVERSA_DA_CAPTURA)
	const wa = new URL(page.url())
	expect(wa.searchParams.get('text')).toBe(MENSAGEM_DA_CAPTURA)
	expect(page.url()).not.toContain('Ana')
	expect(page.url()).not.toContain('99876')

	expect(api.posts).toEqual([
		{
			nome: 'Ana Paula',
			telefone: '83998765432',
			origem: 'INSTAGRAM',
			campanha: 'lancamento-out',
			anuncio: 'video-1',
			link: `${baseURL}${endereco}`,
			corretor: 'ana01',
		},
	])
})

test('sem UTM, o lead vai como SITE e sem campanha', async ({ page, baseURL }) => {
	const api = await montar(page)
	await page.goto('/contato')
	await preencher(page)
	await continuar(page).click()
	await page.waitForURL(url => url.hostname === 'wa.me')
	expect(api.posts).toEqual([
		{ nome: 'Ana Paula', telefone: '83998765432', origem: 'SITE', link: `${baseURL}/contato` },
	])
})

test('WhatsApp incompleto: o erro fica no campo, com foco, e nada é enviado', async ({ page }) => {
	const api = await montar(page)
	await page.goto('/contato')
	await preencher(page, { nome: 'Ana', whatsapp: '(83) 9 9876' })
	await continuar(page).click()

	await expect(whatsapp(page)).toBeFocused()
	await expect(whatsapp(page)).toHaveAttribute('aria-invalid', 'true')
	await expect(whatsapp(page)).toHaveAccessibleDescription('Número incompleto. Confira o DDD e os dígitos.')
	expect(api.posts).toHaveLength(0)
	expect(new URL(page.url()).search).toBe('')

	await whatsapp(page).fill('83998765432')
	await expect(whatsapp(page)).not.toHaveAttribute('aria-invalid', 'true')
})

test('429: avisa, não sai da página e deixa tentar de novo', async ({ page }) => {
	const api = await montar(page, { status: 429 })
	await page.goto('/contato?utm_source=fb')
	await preencher(page)
	await continuar(page).click()

	await expect(page.getByRole('form').getByRole('alert')).toHaveText(MENSAGEM_DO_RESULTADO.limite)
	await expect(page).toHaveURL(/\/contato\?utm_source=fb$/)
	await expect(nome(page)).toHaveValue('Ana Paula')
	await expect(continuar(page)).toBeEnabled()
	await expect(page.getByRole('link', { name: /Fale direto pelo WhatsApp/ })).toBeVisible()

	api.resposta = { status: 201 }
	await continuar(page).click()
	await page.waitForURL(url => url.hostname === 'wa.me')
	expect(api.posts).toHaveLength(2)
})

test('sem rede: avisa e não sai da página', async ({ page }) => {
	await montar(page, 'cair')
	await page.goto('/contato')
	await preencher(page)
	await continuar(page).click()
	await expect(page.getByRole('form').getByRole('alert')).toHaveText(MENSAGEM_DO_RESULTADO.rede)
	expect(new URL(page.url()).pathname).toBe('/contato')
})

test('o envio duplo manda um lead só', async ({ page }) => {
	const api = await montar(page, { status: 201, demoraMs: 800 })
	await page.goto('/contato')
	await preencher(page)
	// os dois envios no mesmo quadro, antes de o React desligar o botão: é o que o `ref` segura
	await page.getByRole('form').evaluate((form: HTMLFormElement) => {
		form.requestSubmit()
		form.requestSubmit()
	})
	await expect(page.getByRole('button', { name: 'Enviando…' })).toHaveAttribute('aria-disabled', 'true')
	await expect(nome(page)).toHaveAttribute('readonly', '')
	await page.waitForURL(url => url.hostname === 'wa.me')
	expect(api.posts).toHaveLength(1)
})

test.describe('no celular', () => {
	const { defaultBrowserType: _, ...celular } = devices['Pixel 7']
	test.use(celular)

	test('o formulário cabe na primeira tela, sem rolagem lateral', async ({ page }) => {
		await montar(page)
		await page.goto('/contato')
		await expect(continuar(page)).toBeEnabled()
		const largura = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
		expect(largura[0]).toBeLessThanOrEqual(largura[1] as number)
		await expect(nome(page)).toBeInViewport()
		await expect(whatsapp(page)).toHaveAttribute('inputmode', 'tel')
	})
})
