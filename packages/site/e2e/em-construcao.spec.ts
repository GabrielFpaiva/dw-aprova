import { expect, test } from '@playwright/test'

/** G06 e G06.1. O caminho feliz exige sessão (ver sem-permissao.spec.ts); fica o fallback. */
test.describe('G06 · Ainda não implementado', () => {
	test('sem sessão, a G06 manda para o login', async ({ page }) => {
		await page.goto('/dwhub/em-construcao/agendar-visita-pela-navbar')
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})
	test('sem sessão, a lista também', async ({ page }) => {
		await page.goto('/dwhub/em-construcao')
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})
})
