import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * G01 · Busca global da navbar (task 22). A API é falsa (`page.route`): o recorte por papel e por
 * carteira é provado no Postgres (`packages/api/src/hub/usecases/BuscaGlobal.test.ts`); aqui, o que
 * a tela faz com a resposta: o teclado do combobox, a navegação sem recarregar para a tela de cada
 * papel, a espera antes de buscar, a resposta velha que não sobrescreve a nova, o vazio e o erro.
 */

const API = 'http://localhost:3101'
const CLIENTE = '11111111-1111-4111-8111-111111111111'
const NEGOCIACAO = '22222222-2222-4222-8222-222222222222'
const PROCESSO = '33333333-3333-4333-8333-333333333333'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const vazio = { itens: [], temMais: false }

const RESULTADO = {
	clientes: {
		itens: [
			{
				id: CLIENTE,
				nome: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				corretor: 'Ana Lima',
			},
		],
		temMais: false,
	},
	negociacoes: {
		itens: [
			{
				id: NEGOCIACAO,
				clienteId: CLIENTE,
				cliente: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				corretor: 'Ana Lima',
			},
		],
		temMais: false,
	},
	processos: {
		itens: [
			{
				id: PROCESSO,
				negociacaoId: NEGOCIACAO,
				cliente: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				etapa: 'EM_ANALISE',
			},
		],
		temMais: false,
	},
}

type Papel = 'CORRETOR' | 'CORRESPONDENTE' | 'GERENTE'

/** As buscas que a tela pediu, pelo termo. */
async function montarApi(
	page: Page,
	papel: Papel,
	responder: (termo: string, route: Route) => Promise<void>,
) {
	const termos: string[] = []
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'e2e', nome: 'Ana Lima', papel }))
	// as telas de destino não importam aqui: sem dado, elas mostram o erro dentro do quadro
	await page.route(new RegExp(`^${API}/hub/(?!busca).*`), route => route.fulfill({ status: 500, body: '' }))
	await page.route(new RegExp(`^${API}/hub/busca\\?`), async route => {
		const termo = new URL(route.request().url()).searchParams.get('q') ?? ''
		termos.push(termo)
		await responder(termo, route)
	})
	return termos
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

function contarCarregamentos(page: Page): { total: number } {
	const contagem = { total: 0 }
	page.on('load', () => {
		contagem.total++
	})
	return contagem
}

const campo = (page: Page) => page.getByRole('combobox', { name: 'Buscar por nome ou CPF' })
const painel = (page: Page) => page.locator('.dwhub-busca-global-painel')
const opcao = (page: Page, nome: RegExp | string) => page.getByRole('option', { name: nome })

test.describe('Hub · G01 busca global', () => {
	test('corretor: as setas andam pelas opções e o Enter abre a negociação, sem recarregar', async ({
		page,
	}) => {
		const termos = await montarApi(page, 'CORRETOR', (_, route) => json(route, RESULTADO))
		await entrar(page)
		const carregamentos = contarCarregamentos(page)

		await campo(page).click()
		await page.keyboard.type('ana', { delay: 30 })
		const lista = page.getByRole('listbox', { name: 'Resultados da busca' })
		await expect(lista).toBeVisible()
		await expect(campo(page)).toHaveAttribute('aria-expanded', 'true')
		// uma busca só, depois da pausa, e nada do processo: o corretor não abre a C02
		expect(termos).toEqual(['ana'])
		await expect(lista.getByRole('group', { name: /Clientes/ })).toBeVisible()
		await expect(lista.getByRole('group', { name: /Negociações/ })).toBeVisible()
		await expect(lista.getByRole('group', { name: /Processos/ })).toHaveCount(0)
		await expect(page.getByRole('option')).toHaveCount(2)

		await page.keyboard.press('ArrowDown')
		await expect(page.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true')
		await page.keyboard.press('ArrowDown')
		const negociacao = page.getByRole('option').nth(1)
		await expect(negociacao).toHaveAttribute('aria-selected', 'true')
		await expect(campo(page)).toHaveAttribute(
			'aria-activedescendant',
			(await negociacao.getAttribute('id')) ?? '',
		)
		// em volta: da última para a primeira
		await page.keyboard.press('ArrowDown')
		await expect(page.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true')
		await page.keyboard.press('ArrowUp')
		await page.keyboard.press('Enter')

		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${NEGOCIACAO}$`))
		expect(carregamentos.total).toBe(0)
	})

	test('o clique numa opção abre o cliente', async ({ page }) => {
		await montarApi(page, 'CORRETOR', (_, route) => json(route, RESULTADO))
		await entrar(page)
		await campo(page).fill('ana')
		await opcao(page, /Ana Paula Santos.*CPF/)
			.first()
			.click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
	})

	test('correspondente: só os processos, que abrem a C02', async ({ page }) => {
		// mesmo que a resposta trouxesse clientes e negociações, a tela não os oferece a quem não os abre
		await montarApi(page, 'CORRESPONDENTE', (_, route) => json(route, RESULTADO))
		await entrar(page)
		await campo(page).fill('ana')
		await expect(page.getByRole('group', { name: /Processos/ })).toBeVisible()
		await expect(page.getByRole('option')).toHaveCount(1)
		await expect(page.getByRole('option')).toContainText('Em análise')
		await page.getByRole('option').click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/financiamentos/${PROCESSO}$`))
	})

	test('Gerente: os três grupos, e o processo abre na negociação', async ({ page }) => {
		await montarApi(page, 'GERENTE', (_, route) => json(route, RESULTADO))
		await entrar(page)
		await campo(page).fill('ana')
		await expect(page.getByRole('option')).toHaveCount(3)
		await page
			.getByRole('group', { name: /Processos/ })
			.getByRole('option')
			.click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${NEGOCIACAO}$`))
	})

	test('a resposta velha não sobrescreve a nova', async ({ page }) => {
		await montarApi(page, 'CORRETOR', async (termo, route) => {
			if (termo === 'ana') {
				// a primeira busca demora e volta depois da segunda; a tela já a cancelou
				await new Promise(r => setTimeout(r, 1500))
				await json(route, RESULTADO).catch(() => {})
				return
			}
			await json(route, { clientes: vazio, negociacoes: vazio, processos: vazio })
		})
		await entrar(page)
		await campo(page).fill('ana')
		await page.waitForRequest(r => r.url().includes('/hub/busca?q=ana'))
		await campo(page).fill('ana zzz')
		await expect(painel(page).getByText('Nenhum resultado para “ana zzz”.')).toBeVisible()
		await page.waitForTimeout(1800)
		await expect(painel(page).getByText('Nenhum resultado para “ana zzz”.')).toBeVisible()
		await expect(page.getByRole('option')).toHaveCount(0)
	})

	test('o Esc fecha a lista com o foco no campo, e o segundo limpa o campo', async ({ page }) => {
		await montarApi(page, 'CORRETOR', (_, route) => json(route, RESULTADO))
		await entrar(page)
		await campo(page).fill('ana')
		await expect(page.getByRole('listbox')).toBeVisible()

		await page.keyboard.press('Escape')
		await expect(page.getByRole('listbox')).toBeHidden()
		await expect(campo(page)).toBeFocused()
		await expect(campo(page)).toHaveValue('ana')
		// a seta reabre a mesma lista
		await page.keyboard.press('ArrowDown')
		await expect(page.getByRole('listbox')).toBeVisible()

		await page.keyboard.press('Escape')
		await page.keyboard.press('Escape')
		await expect(campo(page)).toHaveValue('')
		await expect(campo(page)).toBeFocused()
	})

	test('sair do campo fecha a lista', async ({ page }) => {
		await montarApi(page, 'CORRETOR', (_, route) => json(route, RESULTADO))
		await entrar(page)
		await campo(page).fill('ana')
		await expect(page.getByRole('listbox')).toBeVisible()
		await page.locator('.dwhub-tela-corpo').click({ position: { x: 5, y: 5 } })
		await expect(page.getByRole('listbox')).toBeHidden()
	})

	test('o vazio diz o termo e que a busca olha só a carteira', async ({ page }) => {
		await montarApi(page, 'CORRETOR', (_, route) =>
			json(route, { clientes: vazio, negociacoes: vazio, processos: vazio }),
		)
		await entrar(page)
		await campo(page).fill('zeca')
		await expect(painel(page).getByText('Nenhum resultado para “zeca”.')).toBeVisible()
		await expect(page.getByText('A busca olha só a sua carteira.')).toBeVisible()
	})

	test('a falha oferece tentar de novo, que busca na hora', async ({ page }) => {
		let falhar = true
		const termos = await montarApi(page, 'CORRETOR', (_, route) =>
			falhar ? route.fulfill({ status: 500, body: '' }) : json(route, RESULTADO),
		)
		await entrar(page)
		await campo(page).fill('ana')
		await expect(painel(page).getByText('Não foi possível buscar agora.')).toBeVisible()
		falhar = false
		await painel(page).getByRole('button', { name: 'Tentar de novo' }).click()
		await expect(page.getByRole('option')).toHaveCount(2)
		await expect(campo(page)).toBeFocused()
		expect(termos).toEqual(['ana', 'ana'])
	})

	test('com uma letra só, não busca', async ({ page }) => {
		const termos = await montarApi(page, 'CORRETOR', (_, route) => json(route, RESULTADO))
		await entrar(page)
		await campo(page).fill('a')
		await page.waitForTimeout(600)
		expect(termos).toEqual([])
		await expect(page.getByRole('listbox')).toBeHidden()
	})
})

test.describe('Hub · G01 busca global no celular', () => {
	test.use({ viewport: { width: 390, height: 780 } })

	test('a lupa abre a busca na barra; o Esc fecha a lista e não a busca; escolher fecha tudo', async ({
		page,
	}) => {
		await montarApi(page, 'CORRETOR', (_, route) => json(route, RESULTADO))
		await entrar(page)
		await expect(campo(page)).toBeHidden()

		// 06/11: a busca saiu da gaveta e virou a lupa da barra
		await page.getByRole('button', { name: 'Abrir menu' }).click()
		await expect(campo(page)).toBeHidden()
		await page.keyboard.press('Escape')

		await page.getByRole('button', { name: 'Buscar' }).click()
		await expect(campo(page)).toBeFocused()
		await expect(campo(page)).toBeInViewport()
		await campo(page).fill('ana')
		await expect(page.getByRole('option').first()).toBeInViewport()
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

		await page.keyboard.press('Escape')
		await expect(page.getByRole('listbox')).toBeHidden()
		await expect(campo(page)).toBeVisible()

		await page.keyboard.press('ArrowDown')
		await page.getByRole('option').first().click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeVisible()
		await expect(campo(page)).toBeHidden()
	})

	test('o Esc com o campo vazio fecha a busca e devolve o foco à lupa', async ({ page }) => {
		await montarApi(page, 'CORRETOR', (_, route) => json(route, RESULTADO))
		await entrar(page)
		const lupa = page.getByRole('button', { name: 'Buscar' })
		await lupa.click()
		await expect(campo(page)).toBeFocused()
		await page.keyboard.press('Escape')
		await expect(campo(page)).toBeHidden()
		await expect(lupa).toBeFocused()
	})

	// Codex na #366: a lupa só aparece depois que a busca fecha; o foco dado antes disso se perdia
	test('o X da busca fecha a busca e devolve o foco à lupa', async ({ page }) => {
		await montarApi(page, 'CORRETOR', (_, route) => json(route, RESULTADO))
		await entrar(page)
		const lupa = page.getByRole('button', { name: 'Buscar' })
		await lupa.click()
		await page.getByRole('button', { name: 'Fechar busca' }).click()
		await expect(campo(page)).toBeHidden()
		await expect(lupa).toBeFocused()
	})
})
