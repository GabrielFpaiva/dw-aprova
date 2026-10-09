import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B12 · A unidade foi bloqueada entre a B07 e a confirmação. Review da task 46: o Esc do diálogo
 * chamava o "Ver estoque completo" e levava o corretor à B10, sem o cliente. O Esc volta à escolha.
 *
 * A API é falsa, em `page.route`: o `POST /negociacoes` responde a corrida que o `IniciarNegociacao`
 * resolve na transação.
 */

const API = 'http://localhost:3101'
const CLIENTE = '11111111-1111-4111-8111-111111111111'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const opcao = (interesseId: string, numero: string, disponivel: boolean) => ({
	interesseId,
	unidadeId: `u-${interesseId}`,
	preferenciaAndar: null,
	unidade: `Reserva do Vale · T2 · ${numero}`,
	andar: 4,
	quartos: 2,
	metragem: '58.00',
	valor: '334000.00',
	disponivel,
	motivo: disponivel ? null : 'Em outra negociação',
})

async function montar(page: Page) {
	const api = { leituras: 0, tomada: false }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === '/hub/corretor/negociacao/nova') {
			api.leituras++
			return responder(route, 200, {
				clienteId: CLIENTE,
				cliente: 'Ana Paula Santos',
				opcoes: [opcao('i1', '411', !api.tomada), opcao('i2', '512', true)],
			})
		}
		if (caminho === '/negociacoes' && req.method() === 'POST') {
			api.tomada = true
			return responder(route, 409, { error: 'UNIDADE_INDISPONIVEL' })
		}
		return route.fulfill({ status: 500, headers: CORS, body: '' })
	})
	return api
}

async function entrarComoCorretor(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test('na unidade tomada, o Esc volta à escolha da B07, relida, e não sai para o estoque', async ({
	page,
}) => {
	const api = await montar(page)
	await entrarComoCorretor(page)
	await page.goto(`/dwhub/negociacoes/nova?cliente=${CLIENTE}&interesse=i1`)

	await page.locator('.dwhub-acoes-lado-a-lado').getByRole('button', { name: 'Iniciar negociação' }).click()
	const dialogo = page.getByRole('alertdialog', { name: 'Essa unidade acabou de ser bloqueada' })
	await expect(dialogo).toBeVisible()
	await expect.poll(() => dialogo.evaluate(el => el.contains(document.activeElement))).toBe(true)
	const leiturasAntes = api.leituras

	await page.keyboard.press('Escape')

	await expect(dialogo).toHaveCount(0)
	await expect(page).toHaveURL(/\/dwhub\/negociacoes\/nova\?/)
	await expect.poll(() => api.leituras).toBeGreaterThan(leiturasAntes)
})
