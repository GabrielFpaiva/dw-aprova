import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/** B10 do corretor com a API falsa em `page.route`: `packages/api` não roda aqui. */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({
		status,
		contentType: 'application/json',
		headers: { 'access-control-allow-origin': '*' },
		body: JSON.stringify(corpo),
	})
}

async function entrarComoCorretor(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route('**/equipe/me', route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test.describe('B10 · Imóveis do corretor', () => {
	/** Anexo B, item 25: sem empreendimento, a tela ficava no esqueleto para sempre. */
	test('sem empreendimento no estoque, diz isso em vez de carregar para sempre', async ({ page }) => {
		await entrarComoCorretor(page)
		await page.route(new RegExp(`^${API}/hub/admin/imoveis$`), route => json(route, { empreendimentos: [] }))
		await page.goto('/dwhub/imoveis')

		await expect(
			page.getByText('Nenhum empreendimento à venda ainda. Quem cadastra e publica é o Gerente.'),
		).toBeVisible()
		await expect(page.getByRole('status')).toHaveCount(0)
	})
})
