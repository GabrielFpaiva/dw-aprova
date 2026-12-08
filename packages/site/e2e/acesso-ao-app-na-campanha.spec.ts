import { expect, test } from '@playwright/test'

test.describe('app e vídeo na LP de anúncio', () => {
	test('abre o vídeo na primeira visita e não reabre; o app fica travado sem contato', async ({ page }) => {
		await page.goto('/seu-apartamento')
		await expect(page.locator('dialog.lp-video')).toBeVisible()
		await page.getByRole('button', { name: 'Fechar vídeo' }).click()
		await page.reload()
		await expect(page.getByRole('button', { name: 'Assistir ao vídeo' })).toBeEnabled()
		await expect(page.locator('dialog.lp-video')).toBeHidden()
		await expect(page.getByRole('link', { name: 'Baixar na Google Play' })).toHaveCount(0)
		await page.getByRole('button', { name: 'Assistir ao vídeo' }).click()
		await expect(page.locator('dialog.lp-video')).toBeVisible()
	})

	test('quem já deixou o contato vê os links do app', async ({ page }) => {
		await page.addInitScript(() => {
			localStorage.setItem('dw-video-visto', '1')
			localStorage.setItem('dw-acesso-liberado', '1')
		})
		await page.goto('/seu-apartamento')
		await expect(page.getByRole('link', { name: 'Baixar na Google Play' })).toHaveAttribute(
			'href',
			'https://play.google.com/store/apps/details?id=br.com.dwimoveisjp.app',
		)
		await expect(page.getByRole('link', { name: 'Baixar na App Store' })).toBeVisible()
		await expect(page.getByRole('link', { name: 'Usar versão web' })).toBeVisible()
	})
})
