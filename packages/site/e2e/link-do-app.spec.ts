import { expect, test } from '@playwright/test'
import { linksDoAcesso } from '../lib/acessoAoApp'

/** O iPad que se apresenta como Mac só se revela no navegador; o resto do `/app` está no `route.test.ts`. */
const { ios, web } = linksDoAcesso()

test.use({
	userAgent:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
})

for (const [aparelho, toques, destino] of [
	['iPad que se apresenta como Mac', 5, ios],
	['Mac', 0, web],
] as const) {
	test(`/app no ${aparelho} leva ao lugar certo`, async ({ page }) => {
		await page.addInitScript(n => {
			Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => n })
		}, toques)
		// as lojas não são visitadas de verdade
		await page.route(/apps\.apple\.com|dw-aprova-app\.vercel\.app/, rota => rota.fulfill({ body: 'destino' }))
		await page.goto('/app')
		await expect(page).toHaveURL(destino)
	})
}
