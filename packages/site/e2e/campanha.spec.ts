import { expect, type Page, test } from '@playwright/test'

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'content-type',
	'access-control-allow-methods': 'POST, OPTIONS',
}

async function preparar(page: Page, status = 201, corpo = '{"recebido":true}') {
	const posts: Record<string, string>[] = []
	const eventos: unknown[][] = []
	let scripts = 0
	page.on('console', msg => {
		if (msg.text().startsWith('DW_PIXEL_TEST:')) eventos.push(JSON.parse(msg.text().slice(14)))
	})
	await page.route('https://connect.facebook.net/**', route => {
		scripts++
		return route.fulfill({
			contentType: 'application/javascript',
			body: `window.fbq.callMethod = (...args) => console.info('DW_PIXEL_TEST:' + JSON.stringify(args)); window.fbq.queue.splice(0).forEach(args => window.fbq.callMethod(...args));`,
		})
	})
	await page.route('http://localhost:3101/leads/captura', route => {
		if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		posts.push(route.request().postDataJSON())
		return route.fulfill({ status, headers: CORS, contentType: 'application/json', body: corpo })
	})
	await page.route('https://wa.me/**', route =>
		route.fulfill({ contentType: 'text/html', body: '<p>WhatsApp de teste</p>' }),
	)
	return { posts, eventos, scripts: () => scripts }
}

async function preencher(page: Page) {
	await page.getByLabel('Seu nome').fill('Pessoa de teste')
	await page.getByLabel('WhatsApp com DDD').fill('83999999999')
}

test('aceite, origem do anúncio e um Lead só depois de gravar; WhatsApp sem dados pessoais', async ({
	page,
}) => {
	const estado = await preparar(page)
	await page.goto(
		'/seu-apartamento?utm_source=fb&utm_medium=paid_social&utm_campaign=campanha-42&utm_content=anuncio-7&utm_term=conjunto-3&corretor=ana01',
	)
	await expect(page.getByRole('button', { name: 'Aceitar', exact: true })).toBeVisible()
	expect(estado.scripts()).toBe(0)
	await page.getByRole('button', { name: 'Aceitar', exact: true }).click()
	await expect.poll(() => estado.eventos.some(e => e[2] === 'PageView')).toBe(true)
	expect(estado.eventos.some(e => e[2] === 'Lead')).toBe(false)
	await preencher(page)
	await page.getByRole('form').evaluate((form: HTMLFormElement) => {
		form.requestSubmit()
		form.requestSubmit()
	})
	await page.waitForURL('https://wa.me/**')
	expect(estado.posts).toHaveLength(1)
	expect(estado.posts[0]).toMatchObject({
		nome: 'Pessoa de teste',
		telefone: '83999999999',
		origem: 'FACEBOOK',
		campanha: 'campanha-42',
		anuncio: 'anuncio-7',
		corretor: 'ana01',
	})
	expect(estado.posts[0]?.link).toContain('utm_term=conjunto-3')
	expect(estado.eventos.filter(e => e[2] === 'Lead')).toHaveLength(1)
	expect(JSON.stringify(estado.eventos)).not.toContain('Pessoa de teste')
	expect(JSON.stringify(estado.eventos)).not.toContain('83999999999')
	expect(page.url()).not.toContain('Pessoa')
})

test('recusar cookies mantém o cadastro e o WhatsApp funcionando sem carregar Meta', async ({ page }) => {
	const estado = await preparar(page)
	await page.goto('/seu-apartamento')
	await page.getByRole('button', { name: 'Recusar', exact: true }).click()
	await preencher(page)
	await page.getByRole('button', { name: 'Continuar no WhatsApp' }).click()
	await page.waitForURL('https://wa.me/**')
	expect(estado.posts).toHaveLength(1)
	expect(estado.scripts()).toBe(0)
	expect(estado.eventos).toHaveLength(0)
})

for (const [status, corpo] of [
	[500, '{}'],
	[429, '{}'],
	[201, '{}'],
] as const) {
	test(`resposta ${status}/${corpo} não dispara Lead nem sai da página`, async ({ page }) => {
		const estado = await preparar(page, status, corpo)
		await page.goto('/seu-apartamento')
		await page.getByRole('button', { name: 'Aceitar', exact: true }).click()
		await preencher(page)
		await page.getByRole('button', { name: 'Continuar no WhatsApp' }).click()
		await expect(page.getByRole('form').getByRole('alert')).toBeVisible()
		expect(estado.eventos.some(e => e[2] === 'Lead')).toBe(false)
		await expect(page).toHaveURL(/\/seu-apartamento$/)
		await expect(page.getByLabel('Seu nome')).toHaveValue('Pessoa de teste')
	})
}

test('preferência persiste e pode ser revogada', async ({ page }) => {
	const estado = await preparar(page)
	await page.goto('/seu-apartamento')
	await page.getByRole('button', { name: 'Aceitar', exact: true }).click()
	await page.reload()
	await expect(page.getByRole('button', { name: 'Preferências de cookies' })).toBeVisible()
	await page.getByRole('button', { name: 'Preferências de cookies' }).click()
	await page.getByRole('button', { name: 'Recusar', exact: true }).click()
	await expect.poll(() => estado.eventos.some(e => e[0] === 'consent' && e[1] === 'revoke')).toBe(true)
	await preencher(page)
	await page.getByRole('button', { name: 'Continuar no WhatsApp' }).click()
	await page.waitForURL('https://wa.me/**')
	expect(estado.eventos.some(e => e[2] === 'Lead')).toBe(false)
})

test('celular: sem transbordo, as lojas na primeira tela, cadastro e links internos acessíveis', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await preparar(page)
	await page.goto('/seu-apartamento')
	await expect(
		page.locator('.campanha-hero').getByRole('link', { name: 'Baixar na Google Play' }),
	).toBeInViewport()
	await page.getByRole('link', { name: 'Prefere conversar? Deixe seu WhatsApp' }).click()
	await expect(page.getByLabel('Seu nome')).toBeInViewport()
	await expect(page.getByRole('button', { name: 'Continuar no WhatsApp' })).toBeInViewport()
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
	await page.getByRole('link', { name: 'Como usamos seus dados', exact: true }).click()
	await expect(page.getByText('Como usamos seus dados neste cadastro')).toBeInViewport()
})

// o formulário traz o aviso de cookies do Pixel: no celular ele tem que estar na primeira tela na chegada, sem clique
// (na revisão de 14/12 os celulares da campanha o empurravam para 962 px numa tela de 844)
for (const viewport of [
	{ width: 390, height: 844 },
	{ width: 360, height: 740 },
]) {
	test(`em ${viewport.width}×${viewport.height} o formulário começa na primeira tela`, async ({ page }) => {
		await page.setViewportSize(viewport)
		await preparar(page)
		await page.goto('/seu-apartamento')
		const topo = await page.locator('#cadastro').evaluate(el => el.getBoundingClientRect().top + scrollY)
		expect(topo).toBeLessThan(viewport.height)
	})
}

// o público tem muita gente mais velha: nada à vista abaixo de 16 px (spec da LP, 14/12)
for (const width of [390, 1440]) {
	test(`em ${width}px nenhum texto à vista fica abaixo de 16 px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 })
		await preparar(page)
		await page.goto('/seu-apartamento')
		const pequenos = await page.evaluate(() =>
			[...document.querySelectorAll('body *')]
				.filter(el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent?.trim()))
				.filter(el => {
					const cs = getComputedStyle(el)
					const caixa = el.getBoundingClientRect()
					return (
						cs.visibility !== 'hidden' && caixa.width > 0 && caixa.height > 0 && !el.closest('.so-leitor')
					)
				})
				.filter(el => Number.parseFloat(getComputedStyle(el).fontSize) < 16)
				.map(el => `${el.textContent?.trim().slice(0, 40)} (${getComputedStyle(el).fontSize})`),
		)
		expect(pequenos).toEqual([])
	})
}
