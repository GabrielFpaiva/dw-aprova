import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Pedido da Jhulyenne (17/11): na B02 o lead cadastrado por último ficava na última página, e com a lista
 * crescendo ela passaria várias páginas para achá-lo. A lista agora abre pelos mais recentes, e o botão
 * "Mais recentes / Mais antigos", ao lado da busca, inverte com um clique.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`), e ordena pela `?ordem=` como a de verdade.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const lead = (id: string, cliente: string) => ({
	id,
	clienteId: null,
	cliente,
	cpf: '',
	motivoDoBloqueio: null,
	esperandoDesdeEm: new Date(Date.now() - 2 * 3_600_000).toISOString(),
	estado: 'NOVO',
	podeLiberar: false,
	podeEncerrar: true,
	proximoContato: 'CONTATO_PENDENTE',
	origem: null,
	observacao: null,
})

/** Do cadastrado primeiro ao último. */
const PELA_ENTRADA = [
	lead('l1', 'Ana Cadastrada Primeiro'),
	lead('l2', 'Bruno do Meio'),
	lead('l3', 'Carla de Hoje'),
]

const contagem = {
	TODOS: 3,
	NOVO: 3,
	CONTATO_PENDENTE: 0,
	CONTATO_REALIZADO: 0,
	EM_AVALIACAO: 0,
	RECUPERADO: 0,
	SEM_POSSIBILIDADE: 0,
}

/** `comOrdem: false`: a API de antes, que não conhece a ordem nem a devolve. */
async function fila(page: Page, comOrdem = true) {
	const pedidos: string[] = []
	await page.route(new RegExp(`^${API}/hub/corretor/leads(\\?.*)?$`), route => {
		const url = new URL(route.request().url())
		pedidos.push(url.search)
		const ordem = url.searchParams.get('ordem') === 'ANTIGOS' ? 'ANTIGOS' : 'RECENTES'
		return json(route, {
			contagem,
			// 30 no total: a página 2 existe, e trocar a ordem tem de voltar para a 1
			pagina: { atual: Number(url.searchParams.get('pagina') ?? 1), porPagina: 10, total: 30 },
			leads: comOrdem && ordem === 'RECENTES' ? [...PELA_ENTRADA].reverse() : PELA_ENTRADA,
			agora: new Date().toISOString(),
			enviados: [],
			...(comOrdem ? { ordem } : {}),
		})
	})
	return pedidos
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const botao = (page: Page) => page.locator('[data-slot="ordem-da-lista"] button')
const primeiraLinha = (page: Page) => page.locator('.dwhub-tabela-linha').first()

test('a B02 abre pelos mais recentes, e o botão inverte, na URL e na API', async ({ page }) => {
	await entrar(page)
	const pedidos = await fila(page)
	await page.goto('/dwhub/leads')

	await expect(primeiraLinha(page)).toContainText('Carla de Hoje')
	await expect(botao(page)).toHaveText('Mais recentes')
	expect(pedidos.at(-1)).toContain('ordem=RECENTES')

	await botao(page).click()
	await expect(page).toHaveURL(/\/dwhub\/leads\?ordem=ANTIGOS$/)
	await expect(primeiraLinha(page)).toContainText('Ana Cadastrada Primeiro')
	await expect(botao(page)).toHaveText('Mais antigos')
	expect(pedidos.at(-1)).toContain('ordem=ANTIGOS')

	// o recarregar mantém a escolha
	await page.reload()
	await expect(botao(page)).toHaveText('Mais antigos')

	// e um clique volta aos mais recentes, com a URL limpa
	await botao(page).click()
	await expect(page).toHaveURL(/\/dwhub\/leads$/)
	await expect(primeiraLinha(page)).toContainText('Carla de Hoje')
})

test('trocar a ordem volta para a primeira página', async ({ page }) => {
	await entrar(page)
	const pedidos = await fila(page)
	await page.goto('/dwhub/leads?pagina=2')
	await expect(botao(page)).toHaveText('Mais recentes')

	await botao(page).click()
	await expect(page).toHaveURL(/\/dwhub\/leads\?ordem=ANTIGOS$/)
	expect(pedidos.at(-1)).not.toContain('pagina=2')
})

test('com a API de antes, que não ordena, o botão não aparece', async ({ page }) => {
	await entrar(page)
	await fila(page, false)
	await page.goto('/dwhub/leads')
	await expect(primeiraLinha(page)).toContainText('Ana Cadastrada Primeiro')
	await expect(page.locator('[data-slot="ordem-da-lista"]')).toHaveCount(0)
})
