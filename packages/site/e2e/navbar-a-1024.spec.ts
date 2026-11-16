import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 47: a navbar de verdade de cada papel, com a busca global, o sino e a ação verde da tela, entre 1024
 * e 1440 px. Medida em 09/10, antes da task: a 1024 a do Gerente passava 27 a 78 px do padding, a página
 * rolava de lado e a busca sumia (0 px); a do correspondente nos Financiamentos cabia, mas também sem a
 * busca. A API é falsa: as telas mostram o erro dentro do quadro, e a navbar é a do papel.
 */

const API = 'http://localhost:3101'
const json = (route: Route, corpo: unknown, status = 200) =>
	route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })

async function entrar(page: Page, papel: string, tela: string) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, r => json(r, { id: 'e2e', nome: 'Ana Lima', papel }))
	await page.route(new RegExp(`^${API}/notificacoes`), r =>
		json(r, { itens: [], contagem: { total: 3, naoLidas: 2, porTipo: {} }, limite: 1, offset: 0 }),
	)
	await page.route(new RegExp(`^${API}/(?!equipe/me|notificacoes)`), r =>
		r.fulfill({ status: 500, body: '' }),
	)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	if (tela !== '/dwhub') await page.goto(tela)
	await page.waitForSelector('nav.dwhub-navbar')
}

/** O que a barra mostra e se algo passa dela ou da janela. */
function medir(page: Page) {
	return page.evaluate(() => {
		const nav = document.querySelector('nav.dwhub-navbar') as HTMLElement
		const busca = nav.querySelector('.dwhub-busca-global') as HTMLElement | null
		const visivel = (el: Element | null) => !!el && getComputedStyle(el).display !== 'none'
		return {
			gaveta: nav.hasAttribute('data-gaveta'),
			vaza: nav.scrollWidth > nav.clientWidth + 1,
			paginaRola: document.documentElement.scrollWidth > window.innerWidth,
			busca: busca && visivel(busca) ? busca.getBoundingClientRect().width : null,
		}
	})
}

/**
 * As barras que vazavam a 1024 antes da task 47. Desde a task 124 a ação não mora mais na barra (é o botão
 * flutuante), e algumas passaram a caber inteiras: a do correspondente nos Financiamentos e a da Gerente em Imóveis
 * não viram mais gaveta. Vale para todas: nada vaza, a página não rola de lado, e a busca não some.
 */
const QUEM_VAZAVA: [string, string, string][] = [
	['GERENTE', '/dwhub', 'Novo lead'],
	['GERENTE', '/dwhub/imoveis', 'Novo empreendimento'],
	['GERENTE', '/dwhub/equipe', 'Convidar usuário'],
	['CORRESPONDENTE', '/dwhub/financiamentos', 'Nova simulação'],
]

test.describe('Hub · a navbar entre 1024 e 1440 px (task 47)', () => {
	for (const [papel, tela, acao] of QUEM_VAZAVA)
		test(`${papel} em ${tela} a 1024: nada vaza, a busca aparece, e "${acao}" é o botão flutuante`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: 1024, height: 800 })
			await entrar(page, papel, tela)

			// a ação da tela é o botão flutuante, com o texto acima de 900 px (task 124)
			const flutuante = page.getByRole('button', { name: acao, exact: true })
			await expect(flutuante).toHaveClass(/dwhub-botao-flutuante/)
			await expect(flutuante.locator('.dwhub-botao-flutuante-texto')).toBeVisible()
			await expect(flutuante.locator('.dwhub-botao-flutuante-icone')).toBeVisible()
			await expect(flutuante.locator('.dwhub-botao-flutuante-no-celular')).toBeHidden()

			await expect
				.poll(async () => {
					const m = await medir(page)
					return !m.vaza && !m.paginaRola
				})
				.toBe(true)
			const medida = await medir(page)
			// o sino fica na barra, inteira ou em gaveta (task 23)
			await expect(page.locator('a.dwhub-notificacoes')).toBeVisible()
			if (medida.gaveta) {
				// em gaveta, a busca e o menu estão dentro dela
				await page.getByRole('button', { name: 'Abrir menu' }).click()
				await expect(page.locator('.dwhub-navbar-menu .dwhub-item-menu').first()).toBeVisible()
				expect((await medir(page)).paginaRola).toBe(false)
			} else {
				// inteira, a busca cabe (antes da task 47 ela ficava com 0 px)
				expect(medida.busca).toBeGreaterThanOrEqual(120)
			}
		})

	test('o corretor a 1024 continua com a barra inteira e a busca apertada, como o pen', async ({ page }) => {
		await page.setViewportSize({ width: 1024, height: 800 })
		await entrar(page, 'CORRETOR', '/dwhub/clientes')

		await expect(page.getByRole('button', { name: 'Novo cliente' })).toBeVisible()
		const medida = await medir(page)
		expect(medida.gaveta).toBe(false)
		expect(medida.vaza).toBe(false)
		expect(medida.busca).toBeGreaterThanOrEqual(120)
	})

	for (const [papel, tela] of QUEM_VAZAVA)
		test(`${papel} em ${tela} a 1440: a barra inteira, como no pen`, async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 })
			await entrar(page, papel, tela)

			await expect(page.locator('.dwhub-navbar-menu .dwhub-item-menu').first()).toBeVisible()
			const medida = await medir(page)
			expect(medida.gaveta).toBe(false)
			expect(medida.vaza).toBe(false)
		})

	/** Ao alargar a janela, a barra sai da gaveta; ao estreitar, volta: a medida acompanha a largura. */
	test('a gaveta acompanha a largura da janela', async ({ page }) => {
		await page.setViewportSize({ width: 1024, height: 800 })
		await entrar(page, 'GERENTE', '/dwhub/equipe')
		await expect.poll(async () => (await medir(page)).gaveta).toBe(true)

		await page.setViewportSize({ width: 1440, height: 900 })
		await expect.poll(async () => (await medir(page)).gaveta).toBe(false)

		await page.setViewportSize({ width: 1024, height: 800 })
		await expect.poll(async () => (await medir(page)).gaveta).toBe(true)
	})
	/**
	 * Review da #233: a barra que vira gaveta sozinha esconde o menu e as ações; o foco de teclado que estava
	 * neles não pode cair no `body`. Ele vai ao botão da gaveta, e volta ao menu quando a barra se abre.
	 */
	test('o foco não se perde quando a barra entra ou sai da gaveta sozinha', async ({ page }) => {
		const focoNaNavbar = () =>
			page.evaluate(() => {
				const foco = document.activeElement as HTMLElement | null
				return {
					naNavbar: !!foco?.closest('nav.dwhub-navbar'),
					rotulo: foco?.getAttribute('aria-label') ?? foco?.textContent?.trim() ?? '',
					aVista: !!foco && foco.getClientRects().length > 0,
				}
			})

		await page.setViewportSize({ width: 1440, height: 900 })
		await entrar(page, 'GERENTE', '/dwhub/equipe')
		await page.locator('.dwhub-navbar-menu .dwhub-item-menu').first().focus()

		await page.setViewportSize({ width: 1024, height: 800 })
		await expect.poll(async () => (await medir(page)).gaveta).toBe(true)
		await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeFocused()

		await page.setViewportSize({ width: 1440, height: 900 })
		await expect.poll(async () => (await medir(page)).gaveta).toBe(false)
		await expect.poll(focoNaNavbar).toMatchObject({ naNavbar: true, aVista: true })

		// o sino fica à vista nas duas barras: o foco nele fica onde está
		await page.locator('a.dwhub-notificacoes').focus()
		await page.setViewportSize({ width: 1024, height: 800 })
		await expect.poll(async () => (await medir(page)).gaveta).toBe(true)
		await expect(page.locator('a.dwhub-notificacoes')).toBeFocused()
	})

	/**
	 * 106.13 (review da frente A, P2-A1): o "Sair" do submenu e o direto da gaveta ficam montados, e o CSS
	 * mostra um só. Montados conforme a gaveta, o React desmontava o que tinha o foco quando a barra entrava
	 * ou saía dela sozinha, e o foco caía no `body`.
	 */
	test('o foco no Sair do submenu não se perde quando a barra vira gaveta', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 })
		await entrar(page, 'GERENTE', '/dwhub/equipe')
		await page.locator('[data-slot="perfil"]').click()
		await page.getByRole('button', { name: 'Sair' }).focus()
		await expect(page.locator('.dwhub-perfil-menu .dwhub-perfil-sair')).toBeFocused()

		await page.setViewportSize({ width: 1024, height: 800 })
		await expect.poll(async () => (await medir(page)).gaveta).toBe(true)
		await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeFocused()
	})

	test('o foco no Sair direto da gaveta não se perde quando a barra sai dela', async ({ page }) => {
		await page.setViewportSize({ width: 1024, height: 800 })
		await entrar(page, 'GERENTE', '/dwhub/equipe')
		await expect.poll(async () => (await medir(page)).gaveta).toBe(true)
		await page.getByRole('button', { name: 'Abrir menu' }).click()
		await page.getByRole('button', { name: 'Sair' }).focus()
		await expect(page.locator('.dwhub-perfil-sair-direto')).toBeFocused()

		await page.setViewportSize({ width: 1440, height: 900 })
		await expect.poll(async () => (await medir(page)).gaveta).toBe(false)
		await expect
			.poll(() =>
				page.evaluate(() => {
					const foco = document.activeElement as HTMLElement | null
					return {
						naNavbar: !!foco?.closest('nav.dwhub-navbar'),
						aVista: !!foco && foco.getClientRects().length > 0,
					}
				}),
			)
			.toEqual({ naNavbar: true, aVista: true })
	})
})
