import { expect, type Page, test } from '@playwright/test'

/**
 * 01 · Abertura, o carrossel das tasks 113 e 119, no navegador: o relógio da página é o do Playwright (`page.clock`), e
 * as margens de tempo deixam folga para o relógio que corre sozinho entre um passo e outro. A página escondida sai da
 * árvore de acessibilidade (`aria-hidden`), então o título à vista é o da página atual.
 *
 * O dedo é de verdade para o navegador: o contexto tem toque (`hasTouch`, o Pixel 7 da config) e os eventos vão pelo
 * CDP (`Input.dispatchTouchEvent`), nunca por `page.mouse`. É o que exercita o `touch-action: pan-y` da section: com
 * ele, o arrasto horizontal chega à página como eventos de ponteiro, sem o navegador roubá-lo para rolar.
 */
const INTERVALO = 3_000
/** O tempo de um intervalo mais a folga do relógio que corre sozinho. */
const UM_INTERVALO = 3_300

const titulo = (page: Page, frase: string) => page.getByRole('heading', { name: frase })
const pontinho = (page: Page, numero: number) => page.getByRole('button', { name: `Página ${numero} de 3` })
const carrossel = (page: Page) => page.getByRole('region', { name: 'Conheça a DW' })

/** Um dedo na tela, pelo CDP: pousa, anda e sai. */
async function dedoNaTela(page: Page) {
	const caixa = await carrossel(page).boundingBox()
	if (!caixa) throw new Error('o carrossel não está na tela')
	const y = caixa.y + caixa.height / 2
	const meio = caixa.x + caixa.width / 2
	const cdp = await page.context().newCDPSession(page)
	const ponto = (x: number) => [{ x, y }]
	return {
		meio,
		pousar: (x = meio) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: ponto(x) }),
		mover: (x: number) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: ponto(x) }),
		sair: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
		/** Pousa, anda em passos até `ate` e sai: o arrasto de verdade, com o dedo passando por cada ponto. */
		async arrastar(de: number, ate: number) {
			await this.pousar(de)
			const passos = 8
			for (let i = 1; i <= passos; i++) await this.mover(de + ((ate - de) * i) / passos)
			await this.sair()
		},
		async tocar(x = meio) {
			await this.pousar(x)
			await this.sair()
		},
	}
}

/**
 * O relógio da página só anda quando o teste manda (`runFor`): o `install` sozinho deixa o tempo correr de verdade, e
 * um toque que não fizesse nada passaria pelo teste porque a troca sozinha chegou 3 s depois.
 */
test.beforeEach(async ({ page }) => {
	const inicio = new Date('2026-01-01T12:00:00')
	await page.clock.install({ time: inicio })
	await page.clock.pauseAt(new Date(inicio.getTime() + 1_000))
})

test('troca sozinha a cada 3 s, o pontinho acompanha, e da última volta à primeira', async ({ page }) => {
	await page.goto('/abertura')
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await expect(pontinho(page, 1)).toHaveAttribute('aria-current', 'true')
	// antes dos 3 s ainda é a primeira
	await page.clock.runFor(INTERVALO - 1_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await page.clock.runFor(UM_INTERVALO - (INTERVALO - 1_000))
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await expect(pontinho(page, 2)).toHaveAttribute('aria-current', 'true')
	await expect(pontinho(page, 1)).not.toHaveAttribute('aria-current', 'true')
	await page.clock.runFor(UM_INTERVALO)
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await expect(pontinho(page, 3)).toHaveAttribute('aria-current', 'true')
	await page.clock.runFor(UM_INTERVALO)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await expect(pontinho(page, 1)).toHaveAttribute('aria-current', 'true')
})

test('o toque na página passa para a próxima, e o pontinho acompanha', async ({ page }) => {
	await page.goto('/abertura')
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	const dedo = await dedoNaTela(page)
	await dedo.tocar()
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await expect(pontinho(page, 2)).toHaveAttribute('aria-current', 'true')
	await dedo.tocar()
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await expect(pontinho(page, 3)).toHaveAttribute('aria-current', 'true')
})

test('arrastar para a esquerda passa, para a direita volta, e o pontinho acompanha', async ({ page }) => {
	await page.goto('/abertura')
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	const dedo = await dedoNaTela(page)
	const direita = dedo.meio + 100
	const esquerda = dedo.meio - 100
	await dedo.arrastar(direita, esquerda)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await expect(pontinho(page, 2)).toHaveAttribute('aria-current', 'true')
	await dedo.arrastar(direita, esquerda)
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await expect(pontinho(page, 3)).toHaveAttribute('aria-current', 'true')
	await dedo.arrastar(esquerda, direita)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await expect(pontinho(page, 2)).toHaveAttribute('aria-current', 'true')
	await expect(pontinho(page, 3)).not.toHaveAttribute('aria-current', 'true')
	// a volta dá a volta nas pontas: da primeira, para a direita, vai à última
	await dedo.arrastar(esquerda, direita)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await dedo.arrastar(esquerda, direita)
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
})

test('o toque no pontinho vai à página dele, a contagem recomeça e o carrossel segue girando', async ({
	page,
}) => {
	await page.goto('/abertura')
	await page.clock.runFor(2_000)
	// o toque também dá foco ao botão: sem o `:focus-visible`, o carrossel parava aqui para sempre
	await pontinho(page, 3).tap()
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await page.clock.runFor(2_000)
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await page.clock.runFor(1_500)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
})

test('depois de um gesto, a próxima troca sozinha vem 3 s depois dele', async ({ page }) => {
	await page.goto('/abertura')
	await page.clock.runFor(2_000)
	const dedo = await dedoNaTela(page)
	await dedo.tocar()
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	// o relógio da primeira página já tinha 2 s: sem o recomeço, a troca viria 1 s depois do gesto
	await page.clock.runFor(2_000)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await page.clock.runFor(1_500)
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
})

test('o dedo na tela segura a troca; soltar depois de 500 ms parado só solta o relógio, e a contagem recomeça dali', async ({
	page,
}) => {
	await page.goto('/abertura')
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	const dedo = await dedoNaTela(page)
	await dedo.pousar()
	await page.clock.runFor(INTERVALO + 1_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await page.clock.runFor(10_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await dedo.sair()
	// parado 13 s não é toque: soltar só libera o relógio, e a página é a mesma
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await page.clock.runFor(2_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await page.clock.runFor(1_500)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
})

test('a seção deixa ao navegador a rolagem na vertical e a pinça', async ({ page }) => {
	await page.goto('/abertura')
	await expect(carrossel(page)).toHaveCSS('touch-action', 'pan-y pinch-zoom')
})

test('o foco do teclado dentro do carrossel segura a troca até sair dele', async ({ page }) => {
	await page.goto('/abertura')
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	// o primeiro focável da tela é o primeiro pontinho
	await page.keyboard.press('Tab')
	await expect(pontinho(page, 1)).toBeFocused()
	await page.clock.runFor(20_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await page.keyboard.press('Tab')
	await page.keyboard.press('Tab')
	await page.keyboard.press('Tab')
	await expect(page.getByRole('button', { name: 'Encontrar meu imóvel' })).toBeFocused()
	await page.clock.runFor(UM_INTERVALO)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
})

test('com o movimento reduzido nada anda sozinho, e o gesto e o pontinho continuam trocando a página', async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await page.goto('/abertura')
	await page.clock.runFor(30_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	const dedo = await dedoNaTela(page)
	await dedo.arrastar(dedo.meio + 100, dedo.meio - 100)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await page.clock.runFor(30_000)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await dedo.tocar()
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await pontinho(page, 1).tap()
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await page.clock.runFor(30_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
})

test('com a barra de status de 47 px a logo começa 16 px abaixo dela, ou mais', async ({ page }) => {
	await page.goto('/abertura')
	const logo = page.getByRole('img', { name: 'DW Aprova' })
	await expect(logo).toBeVisible()
	await page.evaluate(() => document.documentElement.style.setProperty('--safe-area-inset-top', '47px'))
	await expect.poll(async () => (await logo.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(47 + 16)
})
