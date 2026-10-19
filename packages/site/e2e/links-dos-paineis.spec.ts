import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 101 (PR B) · Os links dos painéis: "Follow-up mensal" na B02 e "Interesses" na B04 levam à tela
 * certa pelo router, sem carregar o documento de novo (padrão de `navegacao-sem-recarga.spec.ts`).
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

function contarCarregamentos(page: Page): { total: number } {
	const contagem = { total: 0 }
	page.on('load', () => {
		contagem.total++
	})
	return contagem
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(`${API}/hub/corretor/visao-geral`, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test('"Follow-up mensal" do painel da B02 leva a /dwhub/follow-ups sem recarregar', async ({ page }) => {
	const carregamentos = contarCarregamentos(page)
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route =>
		json(route, {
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
		}),
	)
	await entrar(page)

	await page.getByRole('navigation').getByRole('link', { name: 'Leads' }).click()
	await expect(page).toHaveURL(/\/dwhub\/leads$/)
	await page.getByRole('link', { name: 'Follow-up mensal' }).click()

	await expect(page).toHaveURL(/\/dwhub\/follow-ups$/)
	expect(carregamentos.total).toBe(1)
})

test('"Interesses" do painel da B04 leva a /dwhub/interesses sem recarregar', async ({ page }) => {
	const carregamentos = contarCarregamentos(page)
	await page.route(/\/hub\/corretor\/clientes(\?.*)?$/, route =>
		json(route, {
			contagem: { TODOS: 0, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 0, SEM_NEGOCIACAO: 0 },
			clientes: [],
		}),
	)
	await entrar(page)

	await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
	await expect(page).toHaveURL(/\/dwhub\/clientes$/)
	await page.getByRole('link', { name: 'Interesses' }).click()

	await expect(page).toHaveURL(/\/dwhub\/interesses$/)
	expect(carregamentos.total).toBe(1)
})
