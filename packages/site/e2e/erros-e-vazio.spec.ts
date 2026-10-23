import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * N3 · Erros, vazio e sessão (anexo B, itens 44 e 45, da supertask de 29/09).
 *
 * - A sessão que cai (401) levava a um laço de "Tentar de novo": agora a pessoa sai e vai ao login.
 * - Sem permissão (403) dizia "tente de novo"; agora diz que falta permissão, sem o botão.
 * - Sem perfil, a pessoa ficava presa: agora há "Sair" ao lado do "Tentar de novo".
 * - A tabela vazia era só o cabeçalho; agora diz que não há nada.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

/** A API falsa (`NEXT_PUBLIC_API_URL` do `playwright.config.ts`). Prender o host evita casar a própria página. */
const API = 'http://localhost:3101'
const PERFIL_GERENTE = { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' }
const VISAO_GERAL_GERENTE = {
	equipe: { corretoresAtivos: 0, correspondentesAtivos: 0, convitesPendentes: 0 },
	liberacoes: [],
	desistencias: [],
	pedidosDoTitular: [],
}

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

/** `signOut()` faz `POST .../auth/v1/logout`; conta as chamadas para provar que a sessão foi encerrada. */
function contarLogout(page: Page): { total: number } {
	const logout = { total: 0 }
	page.route(/\/auth\/v1\/logout/, route => {
		logout.total++
		return route.fulfill({ status: 204, body: '' })
	})
	return logout
}

async function entrar(page: Page) {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
}

/** O erro de leitura da tela. Não `getByRole('alert')`: o anunciador de rota do Next também é um. */
const erroDaTela = (page: Page) => page.locator('.dwhub-estado-erro')

function temSessaoGravada(page: Page) {
	return page.evaluate(() =>
		Object.keys(localStorage).some(k => k.startsWith('sb-') && k.includes('auth-token')),
	)
}

test.beforeEach(async ({ page }) => {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
})

test('a sessão que cai numa leitura leva ao login, em vez do "Tentar de novo"', async ({ page }) => {
	const logout = contarLogout(page)
	await page.route(`${API}/equipe/me`, route => json(route, PERFIL_GERENTE))
	await page.route(`${API}/hub/dono/visao-geral`, route => json(route, { error: 'NAO_AUTENTICADO' }, 401))

	await entrar(page)

	// o login é também onde a pessoa começa: é o `signOut` que prova que ela passou pelo Hub e saiu
	await expect.poll(() => logout.total).toBe(1)
	await expect(page).toHaveURL(/\/dwhub\/login\?sessao=encerrada$/)
	await expect(page.getByLabel('E-mail')).toBeVisible()
	await expect(page.getByText('A sua sessão terminou. Entre de novo.')).toBeVisible()
	expect(await temSessaoGravada(page)).toBe(false)
})

/**
 * A sessão revogada ou o perfil que não existe (C-C16): o token ainda vale no Auth, mas a API responde 401
 * a tudo, a começar pelo perfil. A pessoa vai ao login uma vez só, e o login diz por quê — sem o aviso, ela
 * entrava, caía e voltava em silêncio. A conta desativada de verdade é o 403 `CONTA_DESATIVADA` e vai ao
 * aviso (`conta-desativada.spec.ts`).
 */
test('a sessão revogada ou o perfil inexistente (401 em tudo) vai ao login uma vez, com o aviso', async ({
	page,
}) => {
	const logout = contarLogout(page)
	let chamadas401 = 0
	await page.route(new RegExp(`^${API}/`), route => {
		chamadas401++
		return json(route, { error: 'NAO_AUTENTICADO' }, 401)
	})

	await entrar(page)

	await expect(page).toHaveURL(/\/dwhub\/login\?sessao=encerrada$/)
	await expect(page.getByText('o seu acesso pode ter sido desativado')).toBeVisible()
	expect(chamadas401).toBeGreaterThan(0)
	expect(logout.total).toBe(1)
})

test('a sessão que cai no meio do uso, ao trocar de tela, leva ao login', async ({ page }) => {
	const logout = contarLogout(page)
	let sessaoValendo = true
	await page.route(`${API}/equipe/me`, route => json(route, PERFIL_GERENTE))
	await page.route(`${API}/hub/dono/visao-geral`, route =>
		sessaoValendo ? json(route, VISAO_GERAL_GERENTE) : json(route, { error: 'NAO_AUTENTICADO' }, 401),
	)
	await page.route(/\/hub\/admin\/clientes(\?.*)?$/, route =>
		sessaoValendo
			? json(route, { contagem: { TODOS: 0 }, clientes: [] })
			: json(route, { error: 'NAO_AUTENTICADO' }, 401),
	)

	const visaoGeralLida = page.waitForResponse(`${API}/hub/dono/visao-geral`)
	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await visaoGeralLida

	sessaoValendo = false
	await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()

	await expect.poll(() => logout.total).toBe(1)
	// task 43: o login leva a tela em que a pessoa estava, e entrar de novo volta a ela
	await expect(page).toHaveURL(/\/dwhub\/login\?sessao=encerrada&destino=%2Fdwhub%2Fclientes$/)
	sessaoValendo = true
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub\/clientes$/)
})

test('403 numa leitura diz que falta permissão, sem "Tentar de novo"', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route => json(route, PERFIL_GERENTE))
	await page.route(`${API}/hub/dono/visao-geral`, route => json(route, { error: 'NAO_AUTORIZADO' }, 403))

	await entrar(page)

	await expect(erroDaTela(page)).toContainText('Você não tem permissão para ver esta tela.')
	await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(0)
	await expect(page).toHaveURL(/\/dwhub$/)
})

test('500 numa leitura continua oferecendo "Tentar de novo"', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route => json(route, PERFIL_GERENTE))
	await page.route(`${API}/hub/dono/visao-geral`, route =>
		route.fulfill({ status: 502, contentType: 'text/html', body: '<html><body>Bad Gateway</body></html>' }),
	)

	await entrar(page)

	await expect(erroDaTela(page)).toContainText('Não foi possível carregar esta tela.')
	await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
})

test('sem perfil, a pessoa pode sair', async ({ page }) => {
	const logout = contarLogout(page)
	let perfilLendo = true
	await page.route(`${API}/equipe/me`, route =>
		perfilLendo ? json(route, PERFIL_GERENTE) : json(route, { error: 'ERRO_INESPERADO' }, 500),
	)
	await page.route(`${API}/hub/dono/visao-geral`, route => json(route, VISAO_GERAL_GERENTE))

	const perfilLido = page.waitForResponse(`${API}/equipe/me`)
	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await perfilLido
	// a página recarregada relê o perfil, e a leitura falha: a tela que exige papel fica sem perfil
	perfilLendo = false
	await page.goto('/dwhub/clientes')

	await expect(page.getByText('Não foi possível carregar o seu perfil.')).toBeVisible({ timeout: 10_000 })
	await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
	await page.getByRole('button', { name: 'Sair' }).click()

	await expect.poll(() => logout.total).toBe(1)
	await expect(page).toHaveURL(/\/dwhub\/login$/)
	expect(await temSessaoGravada(page)).toBe(false)
})

test('a carteira vazia diz que não há cliente, em vez de mostrar só o cabeçalho', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route => json(route, PERFIL_GERENTE))
	await page.route(`${API}/hub/dono/visao-geral`, route => json(route, VISAO_GERAL_GERENTE))
	await page.route(/\/hub\/admin\/clientes(\?.*)?$/, route =>
		json(route, {
			contagem: { TODOS: 0, EM_NEGOCIACAO: 0, FINANCIAMENTO: 0, CONTRATO_ASSINADO: 0, SEM_NEGOCIACAO: 0 },
			clientes: [],
		}),
	)

	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()

	await expect(page.getByText('CLIENTE', { exact: true })).toBeVisible()
	await expect(page.getByText('Nenhum cliente na carteira ainda.')).toBeVisible()
})
