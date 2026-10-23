import { expect, type Page, test } from '@playwright/test'

/**
 * Home: vídeo de lançamento (1ª visita) e acesso ao app. A API não roda aqui: o POST /leads/captura
 * é interceptado e a Supabase/wa.me nunca são chamadas.
 */
const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'content-type',
	'access-control-allow-methods': 'POST, OPTIONS',
}

async function montar(page: Page, status = 201) {
	const posts: Record<string, string>[] = []
	await page.route(`${API}/leads/captura`, route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		posts.push(req.postDataJSON())
		return route.fulfill({
			status,
			headers: CORS,
			contentType: 'application/json',
			body: JSON.stringify(status === 201 ? { recebido: true } : { code: 'X' }),
		})
	})
	await page.route('https://wa.me/**', route =>
		route.fulfill({ contentType: 'text/html', body: '<p>wa</p>' }),
	)
	return posts
}

const midia = (page: Page) => {
	const urls: string[] = []
	page.on('request', r => {
		if (/\.(mp4|vtt)(\?|$)/.test(r.url())) urls.push(new URL(r.url()).pathname)
	})
	return urls
}

const dialogo = (page: Page) => page.locator('dialog.lp-video')
const player = (page: Page) => page.locator('video.lp-video-player')

test.describe('vídeo de lançamento', () => {
	test('abre mudo na primeira visita; fechar não reabre ao recarregar', async ({ page }) => {
		await page.goto('/')
		await expect(dialogo(page)).toBeVisible()
		await expect(player(page)).toHaveJSProperty('muted', true)
		await dialogo(page).getByRole('button', { name: 'Fechar vídeo' }).click()
		await expect(dialogo(page)).toBeHidden()
		await page.reload()
		await expect(page.getByRole('button', { name: 'Assistir ao vídeo' })).toBeEnabled()
		await expect(dialogo(page)).toBeHidden()
	})

	test.describe('com movimento reduzido', () => {
		test.use({ contextOptions: { reducedMotion: 'reduce' } })
		test('não abre sozinho', async ({ page }) => {
			await page.goto('/')
			await expect(page.getByRole('button', { name: 'Assistir ao vídeo' })).toBeEnabled()
			await expect(dialogo(page)).toBeHidden()
		})
	})

	for (const [largura, arquivo] of [
		[390, '/video/lancamento-9x16.mp4'],
		[1280, '/video/lancamento-16x9.mp4'],
	] as const) {
		test(`a ${largura}px pede ${arquivo} e, fechado, não pede mídia`, async ({ page }) => {
			await page.setViewportSize({ width: largura, height: 800 })
			const pedidos = midia(page)
			await page.goto('/')
			await page.evaluate(() => localStorage.setItem('dw-video-visto', '1'))
			pedidos.length = 0
			await page.reload()
			await expect(page.getByRole('button', { name: 'Assistir ao vídeo' })).toBeEnabled()
			await page.waitForLoadState('networkidle')
			expect(pedidos).toEqual([])
			await page.evaluate(() => localStorage.removeItem('dw-video-visto'))
			await page.reload()
			await expect(dialogo(page)).toBeVisible()
			await expect(player(page)).toHaveAttribute('src', arquivo)
			await expect.poll(() => pedidos.filter(p => p.endsWith('.mp4'))).toContain(arquivo)
			expect(pedidos.filter(p => p.endsWith('.mp4')).every(p => p === arquivo)).toBe(true)
			await expect(player(page).locator('track')).toHaveAttribute('kind', 'captions')
			await expect.poll(() => pedidos.some(p => p.endsWith('.vtt'))).toBe(true)
		})
	}

	test('"Assistir ao vídeo" do hero reabre o vídeo', async ({ page }) => {
		await page.addInitScript(() => localStorage.setItem('dw-video-visto', '1'))
		await page.goto('/')
		await expect(dialogo(page)).toBeHidden()
		await page.getByRole('button', { name: 'Assistir ao vídeo' }).click()
		await expect(dialogo(page)).toBeVisible()
	})
})

test.describe('acesso ao app', () => {
	test.beforeEach(async ({ page }) => {
		await page.addInitScript(() => localStorage.setItem('dw-video-visto', '1'))
	})
	const secao = (page: Page) => page.locator('#acesso-ao-app')

	async function preencher(page: Page) {
		const botao = secao(page).getByRole('button', { name: 'Liberar meu acesso' })
		await expect(botao).toBeEnabled()
		await secao(page).getByLabel('Seu nome').fill('Ana Paula')
		await secao(page).getByLabel('WhatsApp com DDD').fill('83998765432')
		return botao
	}

	test('libera os links no lugar, sem ir ao WhatsApp, e lembra ao recarregar', async ({ page }) => {
		const posts = await montar(page)
		await page.goto('/')
		await (await preencher(page)).click()
		await expect(secao(page).getByRole('link', { name: 'Baixar para Android' })).toHaveAttribute(
			'href',
			/dw-aprova\.apk$/,
		)
		// o formulário some com o foco no botão: o foco vai ao primeiro link liberado
		await expect(secao(page).getByRole('link', { name: 'Baixar para Android' })).toBeFocused()
		await expect(secao(page).locator('[aria-live="polite"]')).toHaveCount(1)
		await expect(secao(page).getByRole('link', { name: 'Usar versão web' })).toHaveAttribute(
			'href',
			/\?instalar=1$/,
		)
		expect(new URL(page.url()).hostname).toBe('localhost')
		expect(posts).toHaveLength(1)
		expect(posts[0]).toMatchObject({ campanha: 'home-acesso-app', origem: 'SITE' })
		await page.reload()
		await expect(secao(page).getByRole('link', { name: 'Baixar para Android' })).toBeVisible()
		await expect(secao(page).getByLabel('Seu nome')).toHaveCount(0)
	})

	test('com erro 500 continua travado e mostra a mensagem', async ({ page }) => {
		await montar(page, 500)
		await page.goto('/')
		await (await preencher(page)).click()
		await expect(secao(page).getByRole('alert')).toBeVisible()
		await expect(secao(page).getByRole('link', { name: 'Baixar para Android' })).toHaveCount(0)
		await expect(secao(page).getByRole('link', { name: 'Usar versão web' })).toHaveCount(0)
	})
})

test('a 360px os dois botões do hero cabem inteiros na tela', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('dw-video-visto', '1'))
	await page.setViewportSize({ width: 360, height: 800 })
	await page.goto('/')
	for (const alvo of [
		page.getByRole('link', { name: /Libere seu acesso ao app/ }),
		page.getByRole('button', { name: 'Assistir ao vídeo' }),
	]) {
		await expect(alvo).toBeVisible()
		const caixa = await alvo.boundingBox()
		expect(caixa?.x).toBeGreaterThanOrEqual(0)
		expect((caixa?.x ?? 0) + (caixa?.width ?? 0)).toBeLessThanOrEqual(360)
	}
})

test.describe('sem rolagem horizontal', () => {
	for (const largura of [360, 390, 768, 1280]) {
		test(`a ${largura}px`, async ({ page }) => {
			await page.setViewportSize({ width: largura, height: 800 })
			await page.goto('/')
			await expect(page.getByRole('button', { name: 'Assistir ao vídeo' })).toBeEnabled()
			const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
			expect(sw).toBeLessThanOrEqual(iw)
			// com o vídeo aberto também
			await page.evaluate(() => {
				localStorage.removeItem('dw-video-visto')
			})
			await page.reload()
			await expect(page.locator('dialog.lp-video')).toBeVisible()
			const [sw2, iw2] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
			expect(sw2).toBeLessThanOrEqual(iw2)
		})
	}
})
