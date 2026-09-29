import { expect, type Locator, type Page, test } from '@playwright/test'
import { FRASES, IMOVEIS } from '../lib/conteudo'

/**
 * A9 · Landing (supertask de 29/09): o carrossel de empreendimentos embaixo da dobra.
 *
 * O carrossel anda pelo `scrollLeft` da faixa, então "andou" e "parou" se leem nele.
 */

const janela = (page: Page) => page.getByRole('region', { name: /Empreendimentos à venda/ })

const rolagem = (faixa: Locator) => faixa.evaluate(el => el.scrollLeft)

async function andouEm(faixa: Locator, ms: number) {
	const antes = await rolagem(faixa)
	await faixa.page().waitForTimeout(ms)
	return (await rolagem(faixa)) - antes
}

test.describe('carrossel de empreendimentos', () => {
	test('desfila sozinho, da direita para a esquerda', async ({ page }) => {
		await page.goto('/')
		const faixa = janela(page)
		await expect(faixa).toBeVisible()
		expect(await andouEm(faixa, 1200)).toBeGreaterThan(10)
	})

	test('o leitor de tela ouve cada empreendimento uma vez: as cópias do laço ficam de fora', async ({
		page,
	}) => {
		await page.goto('/')
		await expect(janela(page).getByRole('listitem')).toHaveCount(IMOVEIS.length)
		// e as cópias existem de verdade na tela, só escondidas da árvore de acessibilidade
		expect(await janela(page).locator('li').count()).toBeGreaterThanOrEqual(IMOVEIS.length * 2)
	})

	test('para com o mouse em cima e volta a andar quando ele sai', async ({ page }) => {
		await page.goto('/')
		const faixa = janela(page)
		await faixa.hover()
		await page.waitForTimeout(100)
		expect(Math.abs(await andouEm(faixa, 900))).toBeLessThanOrEqual(1)

		await page.mouse.move(5, 5)
		expect(await andouEm(faixa, 900)).toBeGreaterThan(10)
	})

	test('para com o foco de teclado', async ({ page }) => {
		await page.goto('/')
		const faixa = janela(page)
		await faixa.focus()
		await page.waitForTimeout(100)
		expect(Math.abs(await andouEm(faixa, 900))).toBeLessThanOrEqual(1)
	})

	test.describe('com movimento reduzido', () => {
		test.use({ contextOptions: { reducedMotion: 'reduce' } })

		test('fica parado e rola à mão', async ({ page }) => {
			await page.goto('/')
			const faixa = janela(page)
			await expect(faixa).toBeVisible()
			await page.waitForTimeout(300)
			expect(await andouEm(faixa, 1200)).toBe(0)

			await faixa.evaluate(el => el.scrollBy({ left: 180 }))
			await expect.poll(() => rolagem(faixa)).toBeGreaterThan(100)
		})
	})

	test.describe('em 820×760', () => {
		test.use({ viewport: { width: 820, height: 760 } })

		// a regra da home: uma tela só, sem rolagem, com a faixa inteira dentro dela — testada com
		// as três frases, porque a mais longa quebra em mais linhas
		test('a home cabe inteira, com a faixa, sem rolagem', async ({ page }) => {
			await page.goto('/')
			for (const frase of FRASES) {
				await page.locator('.dobra h1').evaluate((h1, texto) => {
					h1.textContent = texto
				}, frase)
				const medida = await page.evaluate(() => {
					const dobra = document.querySelector('.dobra') as HTMLElement
					const faixa = document.querySelector('.carrossel') as HTMLElement
					return {
						rolagem: document.documentElement.scrollHeight - window.innerHeight,
						dobraTransborda: dobra.scrollHeight - dobra.clientHeight,
						fimDaFaixa: faixa.getBoundingClientRect().bottom - window.innerHeight,
					}
				})
				expect(medida, frase).toEqual({ rolagem: 0, dobraTransborda: 0, fimDaFaixa: 0 })
			}
		})
	})
})
