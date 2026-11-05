import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 20 · Os filtros e as buscas das listas voltaram filtrando: o recorte vai à API como parâmetro,
 * fica na URL (recarregar mantém) e o vazio diz que foi o filtro. Uma lista de cada papel: a B04 do
 * corretor, a C01 e a A07 do correspondente, a A12 do Gerente.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`), e cada teste anota os caminhos pedidos.
 */

const API = 'http://localhost:3101'
const ALTO_DA_SERRA = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const RESERVA_DO_VALE = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'
const RODRIGO = '2a6c9e14-8b3f-4d75-9e02-6c1a8f4d3b59'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({
		status,
		contentType: 'application/json',
		headers: { 'access-control-allow-origin': '*' },
		body: JSON.stringify(corpo),
	})
}

/** Os caminhos pedidos à API (com a consulta), para afirmar que o filtro foi a ela. */
function anotar(page: Page, padrao: RegExp): string[] {
	const pedidos: string[] = []
	page.on('request', pedido => {
		const url = new URL(pedido.url())
		if (pedido.method() === 'GET' && padrao.test(url.pathname)) pedidos.push(`${url.pathname}${url.search}`)
	})
	return pedidos
}

async function entrarComo(page: Page, papel: 'CORRETOR' | 'CORRESPONDENTE' | 'GERENTE', nome: string) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'e2e', nome, papel }))
	await page.route(/\/hub\/(corretor|gerente|dono)\/visao-geral/, route =>
		route.fulfill({ status: 500, body: '' }),
	)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	// a primeira tela do Hub compila no `next dev` na primeira vez
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
}

const CLIENTE_DO_CORRETOR = {
	id: 'c1',
	nome: 'Thiago Souza',
	cpf: '•••.982.•••-••',
	unidade: null,
	correspondente: null,
	atualizadoEm: '2026-09-28T12:00:00.000Z',
	etapa: 'DOCUMENTOS',
	telefone: null,
	negociacaoId: null,
}

test.describe('B04 · Meus clientes do corretor', () => {
	test('a etapa e a busca vão à API, ficam na URL, e o vazio diz qual filtro', async ({ page }) => {
		await entrarComo(page, 'CORRETOR', 'Marina Souza')
		const pedidos = anotar(page, /^\/hub\/corretor\/clientes$/)
		await page.route(new RegExp(`^${API}/hub/corretor/clientes`), route => {
			const url = new URL(route.request().url())
			const filtrando = url.searchParams.has('etapa') || url.searchParams.has('busca')
			return json(route, {
				contagem: { TODOS: 1, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 1, SEM_NEGOCIACAO: 0 },
				clientes: filtrando ? [] : [CLIENTE_DO_CORRETOR],
			})
		})
		await page.goto('/dwhub/clientes')
		await expect(page.getByRole('link', { name: 'Thiago Souza' })).toBeVisible()

		// o seletor abre a lista, e Esc fecha e devolve o foco ao gatilho (task 46, parcial)
		const seletor = page.getByRole('button', { name: 'Filtrar por etapa: Todas as etapas' })
		await seletor.click()
		await expect(page.getByRole('listbox')).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(page.getByRole('listbox')).toHaveCount(0)
		await expect(seletor).toBeFocused()

		// o toque fora fecha: só `pointerdown`, sem o `mousedown` que o toque não manda (task 46)
		await seletor.click()
		await expect(page.getByRole('listbox')).toBeVisible()
		await page.locator('body').dispatchEvent('pointerdown')
		await expect(page.getByRole('listbox')).toHaveCount(0)

		await seletor.click()
		await page.getByRole('option', { name: 'Simulação pronta' }).click()
		await expect(page).toHaveURL(/\/dwhub\/clientes\?etapa=SIMULACAO_PRONTA$/)
		await expect(page.getByText('Nenhum cliente na etapa "Simulação pronta".')).toBeVisible()
		expect(pedidos).toContain('/hub/corretor/clientes?etapa=SIMULACAO_PRONTA')

		await page.getByRole('searchbox', { name: 'Buscar por nome ou CPF' }).fill('Thiago')
		await expect(page).toHaveURL(/\?etapa=SIMULACAO_PRONTA&busca=Thiago$/)
		await expect(page.getByText('Nenhum cliente com esse nome ou CPF.')).toBeVisible()
		expect(pedidos).toContain('/hub/corretor/clientes?etapa=SIMULACAO_PRONTA&busca=Thiago')

		// recarregar mantém o recorte: a URL é quem guarda
		await page.reload()
		await expect(page.getByRole('button', { name: 'Filtrar por etapa: Simulação pronta' })).toBeVisible()
		await expect(page.getByRole('searchbox', { name: 'Buscar por nome ou CPF' })).toHaveValue('Thiago')

		// "Todas as etapas" tira o filtro da URL
		await page.getByRole('button', { name: 'Filtrar por etapa: Simulação pronta' }).click()
		await page.getByRole('option', { name: 'Todas as etapas' }).click()
		await expect(page).toHaveURL(/\/dwhub\/clientes\?busca=Thiago$/)

		// o "Clientes" da navbar, na própria tela, limpa a URL: o campo segue, e não devolve o texto
		await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
		await expect(page).toHaveURL(/\/dwhub\/clientes$/)
		await expect(page.getByRole('searchbox', { name: 'Buscar por nome ou CPF' })).toHaveValue('')
		await page.waitForTimeout(600)
		await expect(page).toHaveURL(/\/dwhub\/clientes$/)
		await expect(page.getByRole('link', { name: 'Thiago Souza' })).toBeVisible()
	})
})

test.describe('B05 · Interesses do corretor', () => {
	/**
	 * Review da #153: as opções de empreendimento são as da lista aberta (ativos ou encerrados). Ao
	 * trocar de lista, o empreendimento escolhido seguia na URL e na API, e o rótulo caía em "Todos os
	 * empreendimentos": a lista vazia parecia sem filtro. A troca de lista limpa o filtro.
	 */
	test('trocar para os encerrados tira o filtro de empreendimento da URL e da API', async ({ page }) => {
		await entrarComo(page, 'CORRETOR', 'Marina Souza')
		const pedidos = anotar(page, /^\/hub\/corretor\/interesses$/)
		await page.route(new RegExp(`^${API}/hub/corretor/interesses`), route =>
			json(route, {
				novos: 0,
				empreendimentos: new URL(route.request().url()).searchParams.has('encerrados')
					? []
					: [{ id: ALTO_DA_SERRA, nome: 'Alto da Serra' }],
				interesses: [],
			}),
		)
		await page.goto('/dwhub/interesses')
		await page.getByRole('button', { name: 'Filtrar por empreendimento: Todos os empreendimentos' }).click()
		await page.getByRole('option', { name: 'Alto da Serra' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/interesses\\?empreendimento=${ALTO_DA_SERRA}$`))
		expect(pedidos).toContain(`/hub/corretor/interesses?empreendimentoId=${ALTO_DA_SERRA}`)

		await page.getByRole('button', { name: 'Ver encerrados' }).click()
		await expect(page).toHaveURL(/\/dwhub\/interesses$/)
		await expect(page.getByText('Nenhum interesse encerrado.')).toBeVisible()
		await expect(
			page.getByRole('button', { name: 'Filtrar por empreendimento: Todos os empreendimentos' }),
		).toBeVisible()
		expect(pedidos.at(-1)).toBe('/hub/corretor/interesses?encerrados=true')
	})
})

const PROCESSO = {
	id: 'p1',
	cliente: 'Ana Paula Santos',
	unidade: 'Reserva do Vale · T2 · 704',
	protocolo: '2026-0841',
	paradoDesdeEm: '2026-09-27T12:00:00.000Z',
	etapa: 'EM_ANALISE',
	situacao: 'EM_ANALISE',
	acao: 'ACOMPANHAR',
}

test.describe('C01 e A07 · correspondente', () => {
	test('o empreendimento da C01 vai à API e à URL; a busca da A07 também', async ({ page }) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
		const pedidos = anotar(page, /^\/hub\/(correspondente\/visao-geral|admin\/financiamentos)$/)
		await page.route(new RegExp(`^${API}/hub/correspondente/visao-geral`), route => {
			const filtrado = new URL(route.request().url()).searchParams.has('empreendimentoId')
			return json(route, {
				empreendimentos: [
					{ id: ALTO_DA_SERRA, nome: 'Alto da Serra' },
					{ id: RESERVA_DO_VALE, nome: 'Reserva do Vale' },
				],
				indicadores: {
					esperamVoce: { simular: 0, enviar: 0 },
					emAnalise: { total: filtrado ? 0 : 1, maisAntigoDesdeEm: null },
					pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
				},
				total: filtrado ? 0 : 1,
				processos: filtrado ? [] : [PROCESSO],
			})
		})
		await page.route(new RegExp(`^${API}/hub/admin/financiamentos`), route => {
			const buscando = new URL(route.request().url()).searchParams.has('busca')
			return json(route, {
				indicadores: {
					abertos: 1,
					diasMediosEmAnalise: 2,
					emPendencia: 0,
					pendenciasAbertas: 0,
					conformesNoMes: 0,
					contratosNoMes: 0,
				},
				contagem: {
					TODOS: 1,
					DOCUMENTOS: 0,
					SIMULACAO: 0,
					ASSINATURA: 0,
					ENVIADO: 0,
					EM_ANALISE: 1,
					INCONFORME: 0,
				},
				processos: buscando
					? []
					: [
							{
								id: 'p1',
								cliente: 'Ana Paula Santos',
								unidade: 'Reserva do Vale · T2 · 704',
								correspondente: 'Rodrigo Caldas',
								protocolo: '2026-0841',
								paradoDesdeEm: '2026-09-27T12:00:00.000Z',
								etapa: 'EM_ANALISE',
							},
						],
			})
		})
		await page.route(`${API}/equipe/me`, route =>
			json(route, { id: 'e2e', nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' }),
		)
		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('rodrigo@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()
		await expect(page.getByRole('link', { name: 'Ana Paula Santos', exact: true })).toBeVisible()

		await page.getByRole('button', { name: 'Filtrar por empreendimento: Todos os empreendimentos' }).click()
		await page.getByRole('option', { name: 'Alto da Serra' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub\\?empreendimento=${ALTO_DA_SERRA}$`))
		await expect(page.getByText('Nenhum processo seu neste empreendimento agora.')).toBeVisible()
		expect(pedidos).toContain(`/hub/correspondente/visao-geral?empreendimentoId=${ALTO_DA_SERRA}`)
		await expect(
			page.getByRole('button', { name: 'Filtrar por empreendimento: Alto da Serra' }),
		).toBeVisible()

		await page.goto('/dwhub/financiamentos')
		await expect(page.getByRole('link', { name: 'Ana Paula Santos', exact: true })).toBeVisible()
		await page.getByRole('searchbox', { name: 'Buscar cliente ou protocolo' }).fill('0999')
		await expect(page).toHaveURL(/\/dwhub\/financiamentos\?busca=0999$/)
		await expect(page.getByText('Nenhum processo com esse cliente ou protocolo.')).toBeVisible()
		expect(pedidos).toContain('/hub/admin/financiamentos?busca=0999')
	})
})

test.describe('A12 · Auditoria do Gerente', () => {
	test('os filtros da barra vão à API e à URL, e o vazio diz que foi o filtro', async ({ page }) => {
		await entrarComo(page, 'GERENTE', 'Gabriel Fernandes')
		const pedidos = anotar(page, /^\/hub\/admin\/auditoria$/)
		await page.route(new RegExp(`^${API}/hub/admin/auditoria`), route => {
			const filtrado = new URL(route.request().url()).search !== ''
			return json(route, {
				total: filtrado ? 0 : 1,
				autores: [{ id: RODRIGO, nome: 'Rodrigo Caldas' }],
				eventos: filtrado
					? []
					: [
							{
								id: 'ev1',
								em: '2026-09-28T12:00:00.000Z',
								acao: 'aprovar_documento',
								entidade: 'documento',
								entidadeId: 'd1',
								autor: 'Rodrigo Caldas',
								papel: 'CORRESPONDENTE',
								cliente: 'Ana Paula Santos',
								dados: {},
							},
						],
			})
		})
		await page.goto('/dwhub/auditoria')
		await expect(page.getByText('1 evento no período')).toBeVisible()

		await page.getByRole('button', { name: 'Período: Últimos 7 dias' }).click()
		await page.getByRole('option', { name: 'Últimos 30 dias' }).click()
		await expect(page).toHaveURL(/\/dwhub\/auditoria\?periodo=30$/)
		expect(pedidos).toContain('/hub/admin/auditoria?dias=30')

		await page.getByRole('button', { name: 'Filtrar por pessoa: Todas as pessoas' }).click()
		await page.getByRole('option', { name: 'Rodrigo Caldas' }).click()
		await expect(page).toHaveURL(new RegExp(`periodo=30&pessoa=${RODRIGO}$`))
		expect(pedidos).toContain(`/hub/admin/auditoria?dias=30&autorId=${RODRIGO}`)
		await expect(page.getByText('Nenhum evento com esses filtros no período.')).toBeVisible()

		// o chip "Cliente ou unidade" abre um campo; Esc fecha, devolve o foco e o texto continua valendo
		await page.getByRole('button', { name: 'Cliente ou unidade' }).click()
		await page.getByRole('searchbox', { name: 'Cliente ou unidade' }).fill('Ana Paula')
		await expect(page).toHaveURL(/busca=Ana\+Paula$/)
		await page.keyboard.press('Escape')
		await expect(page.getByRole('button', { name: 'Cliente ou unidade: Ana Paula' })).toBeFocused()
		expect(pedidos).toContain(`/hub/admin/auditoria?dias=30&autorId=${RODRIGO}&busca=Ana+Paula`)
	})
})
