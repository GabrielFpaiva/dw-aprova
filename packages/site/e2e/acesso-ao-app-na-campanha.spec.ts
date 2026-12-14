import { expect, test } from '@playwright/test'

const LOJAS = {
	android: 'https://play.google.com/store/apps/details?id=br.com.dwimoveisjp.app',
	ios: 'https://apps.apple.com/br/app/dw-aprova/id6836589472',
}

test.describe('o app na LP de anúncio', () => {
	test('os links do app aparecem sem deixar contato, e o vídeo não abre sozinho', async ({ page }) => {
		await page.goto('/seu-apartamento')
		const hero = page.locator('.campanha-hero')
		await expect(hero.getByRole('link', { name: 'Baixar na Google Play' })).toHaveAttribute(
			'href',
			LOJAS.android,
		)
		await expect(hero.getByRole('link', { name: 'Baixar na App Store' })).toHaveAttribute('href', LOJAS.ios)
		await expect(hero.getByRole('link', { name: 'Baixar na Google Play' })).toBeInViewport()
		const app = page.getByRole('region', { name: 'O que o app faz por você' })
		await expect(app.getByRole('link', { name: 'Baixar na Google Play' })).toBeVisible()
		await expect(app.getByRole('link', { name: 'Usar versão web' })).toBeVisible()
		await page.waitForTimeout(1000)
		await expect(page.locator('dialog.lp-video')).toBeHidden()
	})

	test('o vídeo abre pelo botão', async ({ page }) => {
		await page.goto('/seu-apartamento')
		const botao = page.getByRole('button', { name: 'Assistir ao vídeo' })
		test.skip((await botao.count()) === 0, 'sem NEXT_PUBLIC_VIDEO_URL nesta build')
		await botao.click()
		await expect(page.locator('dialog.lp-video')).toBeVisible()
	})

	for (const [aparelho, userAgent, destino] of [
		['Android', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile', LOJAS.android],
		['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', LOJAS.ios],
		['computador', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0', '#baixar'],
	] as const) {
		test(`"Baixar o app" do topo, no ${aparelho}, leva a ${destino}`, async ({ browser }) => {
			const contexto = await browser.newContext({ userAgent })
			const page = await contexto.newPage()
			await page.goto('/seu-apartamento')
			await expect(
				page.locator('.campanha-topo').getByRole('link', { name: 'Baixar o app' }),
			).toHaveAttribute('href', destino)
			await contexto.close()
		})
	}
})
