import { expect, test } from '@playwright/test'

/** Task 28: o painel do evento (A12.1) no celular ocupa a largura e não rola de lado. */
for (const largura of [390, 768]) {
	test(`A12.1 a ${largura} px: o painel cabe na largura e não rola de lado`, async ({ page }) => {
		await page.setViewportSize({ width: largura, height: 800 })
		await page.goto('/iframe.html?id=hub-admin-a12-auditoria--detalhe-do-evento-aberto&viewMode=story')
		const painel = page.getByRole('dialog')
		await expect(painel).toBeVisible()
		const caixa = await painel.boundingBox()
		expect(caixa?.x).toBeGreaterThanOrEqual(0)
		expect((caixa?.x ?? 0) + (caixa?.width ?? 0)).toBeLessThanOrEqual(largura + 1)
		expect(await painel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
		await expect(painel.getByRole('button', { name: 'Fechar' })).toBeInViewport()
	})
}
