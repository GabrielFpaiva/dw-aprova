import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B07 · Iniciar negociação sem cliente na URL (task 101, item 10). Sem `?cliente=`, ou com um valor que não
 * é UUID, a tela não chama `GET /hub/corretor/negociacao/nova` (a API devolveria 400 e a tela mostraria
 * erro): ela diz para escolher o cliente e leva à lista de Clientes.
 *
 * Um pega-tudo responde 500 a qualquer rota que o teste não previu, e o teste conta as chamadas à B07.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

async function montar(page: Page) {
	const api = { chamadasANova: [] as string[] }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const url = new URL(req.url())
		if (url.pathname === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (url.pathname === '/hub/corretor/negociacao/nova') api.chamadasANova.push(req.url())
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho: url.pathname })
	})
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	return api
}

for (const [nome, caminho] of [
	['sem ?cliente=', '/dwhub/negociacoes/nova'],
	['com ?cliente=abc (não é UUID)', '/dwhub/negociacoes/nova?cliente=abc'],
] as const) {
	test(`B07 ${nome}: pede para escolher o cliente, leva a Clientes e não chama a API da B07`, async ({
		page,
	}) => {
		const api = await montar(page)
		await page.goto(caminho)

		await expect(page.getByText('Escolha o cliente para iniciar a negociação.')).toBeVisible()
		await expect(page.getByRole('link', { name: 'Ir para Clientes' })).toHaveAttribute(
			'href',
			'/dwhub/clientes',
		)
		// nenhum erro de leitura na tela
		// (o anunciador de rota do Next é um `alert` vazio: só conta o que tem texto)
		await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0)
		expect(api.chamadasANova).toEqual([])
	})
}
