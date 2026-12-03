import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 101 (D2): a aba "Financeiro" da Equipe (A11, D03). Ela só aparece quando a API a conta
 * (`FINANCEIRO` na contagem): a API de antes responde 400 a `?aba=FINANCEIRO`, e nesse caso nenhum
 * pedido pode levar a aba, nem com ela colada na URL. A API é falsa, em `page.route`.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

async function entrarComoGerente(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route('**/equipe/me', route => json(route, { id: 'e2e', nome: 'Ana Lima', papel: 'GERENTE' }))
	await page.route(/\/hub\/dono\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const pessoa = (id: string, nome: string, papel: string, situacao = 'ATIVO') => ({
	id,
	nome,
	email: `${nome.toLowerCase().replace(' ', '.')}@dwaprova.com.br`,
	papel,
	carga: null,
	ultimaAtividadeEm: null,
	situacao,
	acoes: [],
})

const equipe = (contagem: Record<string, number>, pessoas: ReturnType<typeof pessoa>[]) => ({
	indicadores: {
		corretoresAtivos: 1,
		corretoresSemLeadNaSemana: 0,
		correspondentesAtivos: 0,
		cargaMediaDoCorrespondente: 0,
		convitesPendentes: 1,
		conviteMaisAntigoEm: null,
	},
	contagem,
	pessoas,
})

const CONTAGEM_DE_ANTES = { TODOS: 2, CORRETORES: 1, CORRESPONDENTES: 0, ADMINISTRADORES: 1, DESATIVADOS: 0 }

/** Responde a equipe e guarda a URL de cada pedido. */
async function montarEquipe(page: Page, comFinanceiro: boolean) {
	const pedidos: string[] = []
	await page.route(new RegExp(`^${API}/hub/admin/equipe(\\?.*)?$`), route => {
		const url = route.request().url()
		pedidos.push(url)
		if (!comFinanceiro) {
			// a API de antes: 400 a uma aba que não conhece
			if (url.includes('aba=FINANCEIRO')) return json(route, { error: 'ABA_INVALIDA' }, 400)
			return json(route, equipe(CONTAGEM_DE_ANTES, [pessoa('c1', 'Carla Dias', 'CORRETOR')]))
		}
		const contagem = { ...CONTAGEM_DE_ANTES, FINANCEIRO: 1 }
		if (url.includes('aba=FINANCEIRO'))
			return json(
				route,
				equipe(contagem, [
					pessoa('f1', 'Fabio Costa', 'FINANCEIRO'),
					pessoa('f2', 'Flavia Nunes', 'FINANCEIRO', 'CONVITE_PENDENTE'),
				]),
			)
		return json(route, equipe(contagem, [pessoa('c1', 'Carla Dias', 'CORRETOR')]))
	})
	return pedidos
}

test.describe('Aba Financeiro da Equipe', () => {
	test('com a chave na contagem, a aba pede ?aba=FINANCEIRO e lista o Financeiro e o convite', async ({
		page,
	}) => {
		await entrarComoGerente(page)
		const pedidos = await montarEquipe(page, true)

		await page.goto('/dwhub/equipe')
		const abas = page.getByRole('tab')
		await expect(abas.nth(4)).toHaveText(/Financeiro\s+1/)
		await expect(abas.nth(3)).toHaveText(/Gerentes/)
		await expect(abas.nth(5)).toHaveText(/Desativados/)

		await page.getByRole('tab', { name: /Financeiro/ }).click()
		await expect(page.getByText('Fabio Costa')).toBeVisible()
		await expect(page.getByText('Flavia Nunes')).toBeVisible()
		await expect(page.getByText('Convite pendente')).toBeVisible()
		expect(pedidos.some(u => u.includes('aba=FINANCEIRO'))).toBe(true)
		await expect(page).toHaveURL(/\/dwhub\/equipe\?aba=FINANCEIRO$/)
		await expect(page.getByRole('tab', { name: /Financeiro/ })).toHaveAttribute('aria-selected', 'true')

		// o perfil é a aba (125-A, C-5): a barra não tem o "Filtrar por perfil", que repetia as abas
		await expect(page.getByRole('button', { name: /Filtrar por perfil/ })).toHaveCount(0)
	})

	test('aba-financeiro sem a chave a aba Financeiro não aparece', async ({ page }) => {
		await entrarComoGerente(page)
		const pedidos = await montarEquipe(page, false)

		await page.goto('/dwhub/equipe')
		// o controle positivo: a lista e as outras cinco abas estão à vista, e só a do Financeiro falta
		await expect(page.getByText('Carla Dias')).toBeVisible()
		await expect(page.getByRole('tab')).toHaveCount(5)
		await expect(page.getByRole('tab', { name: /Gerentes/ })).toBeVisible()
		await expect(page.getByRole('tab', { name: /Desativados/ })).toBeVisible()
		await expect(page.getByRole('tab', { name: /Financeiro/ })).toHaveCount(0)
		await expect(page.getByRole('button', { name: /Filtrar por perfil/ })).toHaveCount(0)
		expect(pedidos.filter(u => u.includes('aba=FINANCEIRO'))).toEqual([])
	})

	test('sem a chave, ?aba=FINANCEIRO na URL vira "Todos" e nenhum pedido leva a aba', async ({ page }) => {
		await entrarComoGerente(page)
		const pedidos = await montarEquipe(page, false)

		await page.goto('/dwhub/equipe?aba=FINANCEIRO')
		await expect(page.getByText('Carla Dias')).toBeVisible()
		await expect(page.getByRole('tab', { name: /Todos/ })).toHaveAttribute('aria-selected', 'true')
		expect(pedidos.length).toBeGreaterThan(0)
		expect(pedidos.filter(u => u.includes('aba=FINANCEIRO'))).toEqual([])
	})

	test('com a chave, ?aba=FINANCEIRO na URL abre a aba Financeiro e a lista dela', async ({ page }) => {
		await entrarComoGerente(page)
		const pedidos = await montarEquipe(page, true)

		await page.goto('/dwhub/equipe?aba=FINANCEIRO')
		await expect(page.getByRole('tab', { name: /Financeiro/ })).toHaveAttribute('aria-selected', 'true')
		await expect(page.getByText('Fabio Costa')).toBeVisible()
		await expect(page.getByText('Flavia Nunes')).toBeVisible()
		// 1º pedido sem a aba (descobre a contagem), 2º com ela
		await expect.poll(() => pedidos.length).toBe(2)
		expect(pedidos[0]).not.toContain('aba=')
		expect(pedidos[1]).toContain('aba=FINANCEIRO')
		expect(new URL(pedidos[0] as string).pathname).toBe('/hub/admin/equipe')
	})
})
