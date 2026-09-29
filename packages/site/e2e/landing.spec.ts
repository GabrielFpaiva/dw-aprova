import { expect, type Locator, type Page, test } from '@playwright/test'
import { FRASES, IMOVEIS } from '../lib/conteudo'

/**
 * A9 · Landing (supertask de 29/09): o carrossel de empreendimentos embaixo da dobra e a troca
 * de página pela barra.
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

type Medida = {
	quadroDoMovimento: number
	quadroDaUrl: number
	animacao: string
	maiorVaoAteMover: number
}

/**
 * Clica num item da barra e acompanha os quadros até a rota nova se mover: em que quadro a URL
 * mudou, em que quadro a animação de entrada estava rodando, e o maior intervalo entre dois
 * quadros até lá (a tela congelada da tentativa com view transitions ficava sem quadro nenhum
 * por mais de meio segundo).
 */
async function clicarEMedir(page: Page, item: string): Promise<Medida> {
	await page.evaluate(() => {
		const w = window as unknown as { __medida: unknown }
		w.__medida = undefined
		const origem = location.pathname
		// a rota que sai pode ser remontada pelo router no meio da troca: vale só a moldura nova e visível
		const velhas = new Set(document.querySelectorAll('.troca-rota'))
		addEventListener(
			'click',
			() => {
				const clique = performance.now()
				const quadros: number[] = []
				let quadroDaUrl = -1
				const passo = (t: number) => {
					quadros.push(t)
					if (quadroDaUrl < 0 && location.pathname !== origem) quadroDaUrl = quadros.length - 1
					const nova = [...document.querySelectorAll<HTMLElement>('.troca-rota')].find(
						el => !velhas.has(el) && el.checkVisibility(),
					)
					const rodando =
						nova && location.pathname !== origem
							? nova
									.getAnimations({ subtree: true })
									.map(a => (a as CSSAnimation).animationName)
									.find(nome => nome?.startsWith('rota-'))
							: undefined
					if (rodando) {
						const vaos = quadros.map((q, i) => q - (i ? quadros[i - 1] : clique))
						w.__medida = {
							quadroDoMovimento: quadros.length - 1,
							quadroDaUrl,
							animacao: rodando,
							maiorVaoAteMover: Math.max(...vaos),
						}
						return
					}
					if (t - clique < 15_000) requestAnimationFrame(passo)
				}
				requestAnimationFrame(passo)
			},
			{ capture: true, once: true },
		)
	})
	await page
		.getByRole('navigation', { name: 'Seções' })
		.getByRole('link', { name: item, exact: true })
		.click()
	const medida = await page.waitForFunction(() => (window as unknown as { __medida?: Medida }).__medida)
	return (await medida.jsonValue()) as Medida
}

test.describe('troca de página pela barra', () => {
	// o `next dev` compila cada rota na primeira visita; a medida é da troca, não da compilação
	test.beforeEach(async ({ page }) => {
		for (const rota of ['/como-funciona', '/colaboradores', '/duvidas', '/']) await page.goto(rota)
		await page.waitForLoadState('networkidle')
	})

	test('a rota nova entra pelo lado do item clicado, no quadro em que aparece, sem congelar', async ({
		page,
	}) => {
		const ida = await clicarEMedir(page, 'Dúvidas')
		expect(ida.animacao).toBe('rota-entra-pela-direita')
		expect(ida.quadroDoMovimento).toBe(ida.quadroDaUrl)
		expect(ida.maiorVaoAteMover).toBeLessThan(250)
		await expect(page).toHaveURL(/\/duvidas$/)

		const volta = await clicarEMedir(page, 'Como funciona')
		expect(volta.animacao, JSON.stringify(volta)).toBe('rota-entra-pela-esquerda')
		expect(volta.quadroDoMovimento).toBe(volta.quadroDaUrl)
		expect(volta.maiorVaoAteMover).toBeLessThan(250)
	})

	test('com a rota demorando, um fio de carregamento aparece no topo e some quando ela chega', async ({
		page,
	}) => {
		await page.route(/\/duvidas\?_rsc=/, async rota => {
			await new Promise(r => setTimeout(r, 1500))
			await rota.continue()
		})
		const fio = page.locator('.carga-rota[data-carregando]')
		await page
			.getByRole('navigation', { name: 'Seções' })
			.getByRole('link', { name: 'Dúvidas', exact: true })
			.click()
		await expect(fio).toBeVisible()
		await expect.poll(() => fio.evaluate(el => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.9)
		await expect(page).toHaveURL(/\/duvidas$/)
		await expect(page.locator('.carga-rota[data-carregando]')).toHaveCount(0)
	})

	test('voltar do navegador só esmaece', async ({ page }) => {
		await clicarEMedir(page, 'Colaboradores')
		await page.goBack()
		await expect(page).toHaveURL(/\/$/)
		await expect(page.locator('.troca-rota')).toHaveAttribute('data-entrada', 'esmaece')
	})

	test.describe('com movimento reduzido', () => {
		test.use({ contextOptions: { reducedMotion: 'reduce' } })

		test('a rota nova só esmaece, sem deslocamento', async ({ page }) => {
			const ida = await clicarEMedir(page, 'Dúvidas')
			expect(ida.animacao).toBe('rota-esmaece')
		})
	})
})
