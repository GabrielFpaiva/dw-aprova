import { expect, type Page, test } from '@playwright/test'
import { COMPRA } from '../../api/scripts/app-e2e/dados'
import { ateOCodigo, codigoMandadoPara, digitarCodigo } from './apoio'

/**
 * A troca de tela da task 111, no Chromium (que tem a View Transitions API com tipos). O `startViewTransition` da página
 * é embrulhado para guardar o tipo que o roteador pediu e, quando a transição fica pronta, as animações dos
 * pseudo-elementos: é o que prova que o `estilos.css` animou o tipo.
 */
interface Transicao {
	tipos: string[] | null
	animacoes: string[]
}

async function registrarTransicoes(page: Page) {
	await page.addInitScript(() => {
		const janela = window as unknown as { __transicoes: Transicao[] }
		janela.__transicoes = []
		const original = document.startViewTransition?.bind(document)
		if (!original) return
		document.startViewTransition = ((arg: { types?: string[] } | (() => void)) => {
			const registro: Transicao = {
				tipos: typeof arg === 'object' && arg.types ? [...arg.types] : null,
				animacoes: [],
			}
			janela.__transicoes.push(registro)
			const transicao = original(arg as never)
			transicao.ready
				.then(() => {
					registro.animacoes = document
						.getAnimations()
						.map(
							a =>
								`${(a.effect as KeyframeEffect | null)?.pseudoElement ?? ''}:${(a as CSSAnimation).animationName}`,
						)
				})
				.catch(() => {})
			return transicao
		}) as typeof document.startViewTransition
	})
}

const ultima = (page: Page) =>
	page.evaluate(() => (window as unknown as { __transicoes: Transicao[] }).__transicoes.at(-1) ?? null)
const quantas = (page: Page) =>
	page.evaluate(() => (window as unknown as { __transicoes: Transicao[] }).__transicoes.length)

test('avançar empilha (a tela nova entra pela direita), e o Voltar desempilha', async ({ page }) => {
	await registrarTransicoes(page)
	await page.goto('/abertura')
	await page.getByRole('button', { name: 'Encontrar meu imóvel' }).click()
	await expect(page).toHaveURL(/\/consentimento$/)
	await expect.poll(async () => (await ultima(page))?.tipos).toEqual(['avancar'])
	await expect
		.poll(async () => (await ultima(page))?.animacoes)
		.toContain('::view-transition-new(root):tela-entra-da-direita')

	await page.goBack()
	await expect(page).toHaveURL(/\/abertura$/)
	await expect.poll(async () => (await ultima(page))?.tipos).toEqual(['voltar'])
	await expect
		.poll(async () => (await ultima(page))?.animacoes)
		.toContain('::view-transition-old(root):tela-sai-para-direita')
})

test('com o movimento reduzido, a tela troca sem transição nenhuma', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await registrarTransicoes(page)
	await page.goto('/abertura')
	await page.getByRole('button', { name: 'Encontrar meu imóvel' }).click()
	await expect(page).toHaveURL(/\/consentimento$/)
	await page.goBack()
	await expect(page).toHaveURL(/\/abertura$/)
	expect(await quantas(page)).toBe(0)
})

test('a troca de aba só funde as telas, com a barra de baixo parada', async ({ page }) => {
	await registrarTransicoes(page)
	const cliente = COMPRA.interesse
	const marcador = await ateOCodigo(page, cliente.cpf, cliente.email)
	await digitarCodigo(page, await codigoMandadoPara(cliente.email, marcador))
	await page.waitForURL(u => !u.pathname.endsWith('/codigo'))
	await page.goto('/minha-compra')
	await page.getByRole('link', { name: 'Perfil' }).click()
	await expect(page).toHaveURL(/\/perfil$/)
	await expect.poll(async () => (await ultima(page))?.tipos).toEqual(['aba'])
	// a barra ganha um nome de transição só na troca de aba: fica no lugar, fora da fusão da tela
	await expect
		.poll(async () => (await ultima(page))?.animacoes.some(a => a.includes('(barra-de-baixo)')))
		.toBe(true)
})
