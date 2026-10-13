import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 43: o link do e-mail leva à tela da notificação, e quem o abre sem sessão (o celular, outro
 * computador, a sessão vencida) caía no login e, depois de entrar, no início do Hub. Agora o login
 * guarda o destino (`?destino=`) e volta a ele. A API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '22222222-2222-4222-8222-222222222222'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

async function montarApi(page: Page) {
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Ana Lima', papel: 'CORRETOR' }),
	)
	// a B08 em si não importa aqui: sem dado, ela mostra o erro dentro do quadro
	await page.route(new RegExp(`^${API}/(hub|notificacoes|negociacoes)`), route =>
		route.fulfill({ status: 500, body: '' }),
	)
}

async function preencherLogin(page: Page) {
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
}

test.describe('Hub · o link do e-mail atravessa o login (task 43)', () => {
	test('sem sessão, o link da negociação leva ao login com o destino, e entrar leva à negociação', async ({
		page,
	}) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
		await montarApi(page)

		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
		await expect(page).toHaveURL(new RegExp(`/dwhub/login\\?destino=%2Fdwhub%2Fnegociacoes%2F${NEGOCIACAO}$`))

		await preencherLogin(page)
		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${NEGOCIACAO}$`))
	})

	test('a query da tela vai junto', async ({ page }) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
		await montarApi(page)

		await page.goto('/dwhub/leads?estado=NOVO')
		await expect(page).toHaveURL(/\/dwhub\/login\?destino=%2Fdwhub%2Fleads%3Festado%3DNOVO$/)

		await preencherLogin(page)
		await expect(page).toHaveURL(/\/dwhub\/leads\?estado=NOVO$/)
	})

	/** O destino é entrada de qualquer um: um link de phishing não sai do domínio depois do login. */
	for (const destino of ['//evil.com', 'https://evil.com', '/%2F%2Fevil.com', '/dwhub/login'])
		test(`destino ${destino} leva ao início do Hub`, async ({ page, baseURL }) => {
			await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
			await montarApi(page)

			await page.goto(`/dwhub/login?destino=${encodeURIComponent(destino)}`)
			await preencherLogin(page)
			// o próprio site, na porta em que ele roda (a 3100 fixa reprovava fora da config padrão, task 100)
			await expect(page).toHaveURL(`${baseURL}/dwhub`)
		})
})

test.describe('Hub · o destino atravessa o 2FA (task 43)', { tag: '@2fa' }, () => {
	test('o login com 2FA leva o destino à verificação em duas etapas', async ({ page }) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: true })
		await montarApi(page)

		await page.goto(`/dwhub/login?destino=${encodeURIComponent(`/dwhub/negociacoes/${NEGOCIACAO}`)}`)
		await preencherLogin(page)
		await expect(page).toHaveURL(
			new RegExp(`/dwhub/duas-etapas\\?destino=%2Fdwhub%2Fnegociacoes%2F${NEGOCIACAO}$`),
		)
	})
})
