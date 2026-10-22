import { expect, type Page, test } from '@playwright/test'

/**
 * 01 · Abertura, o carrossel da task 113, no navegador: o relógio da página é o do Playwright (`page.clock`), e as
 * margens de tempo deixam folga para o relógio que corre sozinho entre um passo e outro. A página escondida sai da
 * árvore de acessibilidade (`aria-hidden`), então o título à vista é o da página atual.
 */
const titulo = (page: Page, frase: string) => page.getByRole('heading', { name: frase })
const pontinho = (page: Page, numero: number) => page.getByRole('button', { name: `Página ${numero} de 3` })
const carrossel = (page: Page) => page.getByRole('region', { name: 'Conheça a DW' })

test.beforeEach(async ({ page }) => {
	await page.clock.install()
})

test('troca sozinha, o pontinho acompanha, e da última volta à primeira', async ({ page }) => {
	await page.goto('/abertura')
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await expect(pontinho(page, 1)).toHaveAttribute('aria-current', 'true')
	await page.clock.runFor(7_000)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await expect(pontinho(page, 2)).toHaveAttribute('aria-current', 'true')
	await expect(pontinho(page, 1)).not.toHaveAttribute('aria-current', 'true')
	await page.clock.runFor(7_000)
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await page.clock.runFor(7_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
})

test('o toque no pontinho vai à página dele, a contagem recomeça e o carrossel segue girando', async ({
	page,
}) => {
	await page.goto('/abertura')
	await page.clock.runFor(4_000)
	// o toque também dá foco ao botão: sem o `:focus-visible`, o carrossel parava aqui para sempre
	await pontinho(page, 3).tap()
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await page.clock.runFor(4_000)
	await expect(titulo(page, 'Corretor ao seu lado')).toBeVisible()
	await page.clock.runFor(3_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
})

test('o dedo na tela segura a troca, e a contagem recomeça quando ele sai', async ({ page }) => {
	await page.goto('/abertura')
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await carrossel(page).dispatchEvent('pointerdown')
	await page.clock.runFor(20_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await carrossel(page).dispatchEvent('pointerup')
	await page.clock.runFor(7_000)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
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
	await page.clock.runFor(7_000)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
})

test('com o movimento reduzido nada anda sozinho, e o pontinho continua trocando a página', async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await page.goto('/abertura')
	await page.clock.runFor(30_000)
	await expect(titulo(page, 'Sua casa começa aqui')).toBeVisible()
	await pontinho(page, 2).tap()
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
	await page.clock.runFor(30_000)
	await expect(titulo(page, 'Tudo pelo celular')).toBeVisible()
})
