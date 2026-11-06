import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * A gaveta da navbar (N2, abaixo de 900 px) × o quadro único do layout `(protegido)` (A7). O quadro
 * fica montado entre as telas e a navbar mora nele: uma gaveta aberta numa tela não pode chegar aberta
 * à seguinte, o foco não pode ficar num item que sumiu com ela, a tela nova começa do topo, e a ação
 * da navbar é a da tela nova, ligada, e não a da anterior.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`), como em `navegacao-sem-recarga.spec.ts`.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const CLIENTES = Array.from({ length: 30 }, (_, i) => ({
	id: `11111111-1111-4111-8111-1111111111${String(i).padStart(2, '0')}`,
	nome: `Cliente ${i + 1}`,
	cpf: '123.456.789-00',
	unidade: null,
	correspondente: null,
	atualizadoEm: '2026-09-28T12:00:00.000Z',
	etapa: 'SEM_NEGOCIACAO',
	telefone: null,
	negociacaoId: null,
}))

async function montarApi(page: Page) {
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Ana Lima', papel: 'CORRETOR' }),
	)
	await page.route(`${API}/hub/corretor/visao-geral`, route => route.fulfill({ status: 500, body: '' }))
	await page.route(new RegExp(`^${API}/hub/corretor/clientes(\\?.*)?$`), route =>
		json(route, {
			contagem: { TODOS: 30, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 0, SEM_NEGOCIACAO: 30 },
			clientes: CLIENTES,
		}),
	)
	await page.route(new RegExp(`^${API}/hub/corretor/leads(\\?.*)?$`), async route => {
		// a leitura demora: a janela em que a navbar da carteira ainda está no quadro
		await new Promise(r => setTimeout(r, 600))
		return json(route, {
			contagem: {
				TODOS: 0,
				NOVO: 0,
				CONTATO_PENDENTE: 0,
				CONTATO_REALIZADO: 0,
				EM_AVALIACAO: 0,
				RECUPERADO: 0,
				SEM_POSSIBILIDADE: 0,
			},
			leads: [],
		})
	})
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test.use({ viewport: { width: 390, height: 844 } })

test.describe('Hub · a gaveta da navbar entre as telas, a 390 px', () => {
	test('o item do menu leva à tela nova com a gaveta fechada, o foco solto e a ação da tela nova', async ({
		page,
	}) => {
		await montarApi(page)
		await entrar(page)
		const navbar = page.getByRole('navigation', { name: 'Hub' })
		const botao = navbar.getByRole('button', { name: /menu$/ })

		// da visão geral à carteira pela gaveta
		await botao.click()
		await navbar.getByRole('link', { name: 'Clientes' }).click()
		await expect(page).toHaveURL(/\/dwhub\/clientes$/)
		await expect(page.getByText('Cliente 30')).toBeAttached()
		await expect(botao).toHaveAttribute('aria-expanded', 'false')
		await expect(navbar.getByRole('link', { name: 'Leads' })).toBeHidden()

		await botao.click()
		await expect(botao).toHaveAttribute('aria-expanded', 'true')
		await navbar.getByRole('link', { name: 'Leads' }).click()
		await expect(page).toHaveURL(/\/dwhub\/leads$/)

		// fechada já no primeiro quadro da tela nova, antes de a leitura dela chegar
		await expect(botao).toHaveAttribute('aria-expanded', 'false')
		await expect(page.locator('.dwhub-navbar[data-gaveta-aberta]')).toHaveCount(0)
		await expect(navbar.getByRole('link', { name: 'Clientes' })).toBeHidden()
		// o foco não ficou num item que sumiu com a gaveta
		const foco = await page.evaluate(() => {
			const el = document.activeElement
			if (!el || el === document.body) return 'body'
			const r = el.getBoundingClientRect()
			return r.width > 0 && r.height > 0 ? 'visivel' : 'escondido'
		})
		expect(foco).not.toBe('escondido')
		expect(await page.evaluate(() => window.scrollY)).toBe(0)
		// sem rolagem de lado a 390 px
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

		// a navbar é a dos leads, ligada, quando a tela chega: o perfil responde e nenhuma ação da
		// tela anterior sobrou nela ("Novo cliente" era da carteira; "Registrar contato" não existe mais).
		// A ação da B02 é o "Novo lead" (06/11), uma vez só.
		await botao.click()
		await expect(navbar.getByRole('link', { name: 'Leads' })).toHaveAttribute('aria-current', 'page')
		await expect(navbar.getByRole('button', { name: 'Registrar contato' })).toHaveCount(0)
		await expect(navbar.getByRole('button', { name: 'Novo cliente' })).toHaveCount(0)
		await expect(navbar.getByRole('button', { name: 'Novo lead' })).toHaveCount(1)
		const acao = navbar.getByRole('button', { name: 'Perfil' })
		await expect(acao).toBeVisible()
		await expect(acao).toBeEnabled()

		// o Esc fecha e devolve o foco ao botão da gaveta
		await acao.focus()
		await page.keyboard.press('Escape')
		await expect(botao).toHaveAttribute('aria-expanded', 'false')
		await expect(botao).toBeFocused()
	})

	test('a gaveta aberta enquanto a tela nova carrega continua aberta quando ela chega', async ({ page }) => {
		await montarApi(page)
		await entrar(page)
		const navbar = page.getByRole('navigation', { name: 'Hub' })
		const botao = navbar.getByRole('button', { name: /menu$/ })

		await botao.click()
		await navbar.getByRole('link', { name: 'Leads' }).click()
		await expect(page).toHaveURL(/\/dwhub\/leads$/)
		// reabre durante a leitura (600 ms): a navbar da tela que chega não remonta a gaveta
		await botao.click()
		await expect(botao).toHaveAttribute('aria-expanded', 'true')
		await expect(navbar.getByRole('button', { name: 'Perfil' })).toBeEnabled()
		await expect(botao).toHaveAttribute('aria-expanded', 'true')
	})
})
