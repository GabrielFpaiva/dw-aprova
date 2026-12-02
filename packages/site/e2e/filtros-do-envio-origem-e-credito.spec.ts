import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 76 · Filtros e selos que faltaram na fila do Gerente: a A02 filtra também pelo estado completo do
 * envio (aceito, expirado, recusado), pela origem e pelo resultado da análise de crédito, e o envio vivo
 * vira selo com o tempo que falta. Os filtros moram na URL, vão à API, trocam sem recarregar a página, e a
 * origem e o crédito só aparecem quando a API os aplica (`recorte` com os dois campos).
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

async function entrarComoGerente(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }),
	)
	await page.route(/\/hub\/(dono|gerente)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
}

const lead = (id: string, cliente: string, extra: object = {}) => ({
	id,
	clienteId: null,
	cliente,
	cpf: null,
	corretor: null,
	corretorId: null,
	motivoDoBloqueio: null,
	esperandoDesdeEm: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
	estado: 'NOVO',
	vencendoOPrazo: false,
	origem: null,
	envio: null,
	podeEnviar: true,
	telefone: null,
	triagem: null,
	triagemDescricao: null,
	triagemDelegadaA: null,
	...extra,
})

const TODOS = [
	lead('l1', 'Ana do Instagram', { origem: 'INSTAGRAM' }),
	lead('l2', 'Bia Sem Origem'),
	lead('l3', 'Caio Aguardando', {
		origem: 'SITE',
		podeEnviar: false,
		envio: {
			situacao: 'AGUARDANDO',
			corretor: 'Rafael Lima',
			expiraEm: new Date(Date.now() + 4 * 60_000 + 10_000).toISOString(),
		},
	}),
]

const FILA = {
	indicadores: {
		naFila: 3,
		novosNaSemana: 3,
		contatoPendente: 0,
		vencendoOPrazo: 0,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: 0,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 3, NOVO: 3, CONTATO_PENDENTE: 0, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	corretores: [],
	correspondentes: [],
	paraEnviar: [],
	leads: TODOS,
	agora: new Date().toISOString(),
}

/** Responde a A02 e guarda cada caminho pedido; `comOrigemECredito` é a API desta task. */
async function fila(page: Page, comOrigemECredito: boolean) {
	const pedidos: string[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(`${url.pathname}${url.search}`)
		const origem = url.searchParams.get('origem')
		const credito = url.searchParams.get('credito')
		const leads = origem && comOrigemECredito ? TODOS.filter(l => l.origem === origem) : TODOS
		return json(route, {
			...FILA,
			leads,
			contagem: { ...FILA.contagem, TODOS: leads.length, NOVO: leads.length },
			recorte: {
				triagem: url.searchParams.get('triagem'),
				atribuicao: url.searchParams.get('atribuicao'),
				...(comOrigemECredito ? { origem, credito } : {}),
			},
		})
	})
	return pedidos
}

const linhas = (page: Page) => page.locator('.dwhub-tabela-linha')

/** Abre o painel "Filtros" da barra (125-A3), escolhe a opção (vale na hora, D-12) e fecha o painel. */
async function escolherNoPainel(page: Page, opcao: string) {
	await page.locator('[data-slot="filtrar"]').click()
	const painel = page.getByRole('dialog', { name: 'Filtros' })
	await painel.getByText(opcao, { exact: true }).click()
	await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
	await expect(painel).toHaveCount(0)
}

test('a A02 filtra pelo envio, pela origem e pelo crédito, na URL e na API, sem recarregar a página', async ({
	page,
}) => {
	await entrarComoGerente(page)
	const pedidos = await fila(page, true)
	await page.goto('/dwhub/leads')
	await expect(linhas(page)).toHaveCount(3)

	// o envio vivo é um selo com quem espera e o que falta
	await expect(page.getByText(/Aguardando Rafael Lima/)).toBeVisible()
	await expect(page.getByText(/Não alterar notificação • [45] min/)).toBeVisible()

	await escolherNoPainel(page, 'Envio expirado')
	await expect(page).toHaveURL(/\/dwhub\/leads\?atribuicao=EXPIRADO$/)
	await expect.poll(() => pedidos.at(-1)).toBe('/hub/dono/leads?atribuicao=EXPIRADO&ordem=RECENTES&pagina=1')

	await escolherNoPainel(page, 'Instagram')
	await expect(page).toHaveURL(/\/dwhub\/leads\?atribuicao=EXPIRADO&origem=INSTAGRAM$/)
	await expect(linhas(page)).toHaveCount(1)
	await expect(page.getByRole('tab', { name: /Todos/ })).toContainText('1')

	await escolherNoPainel(page, 'Recusado')
	await expect(page).toHaveURL(/\/dwhub\/leads\?atribuicao=EXPIRADO&origem=INSTAGRAM&credito=RECUSADO$/)
	await expect
		.poll(() => pedidos.at(-1))
		.toBe('/hub/dono/leads?atribuicao=EXPIRADO&origem=INSTAGRAM&credito=RECUSADO&ordem=RECENTES&pagina=1')

	await page.reload()
	await expect(page.getByRole('button', { name: 'Tirar o filtro Origem: Instagram' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Tirar o filtro Crédito: Recusado' })).toBeVisible()

	// o ✕ do chip tira o filtro da URL e da API
	await page.getByRole('button', { name: 'Tirar o filtro Origem: Instagram' }).click()
	await expect(page).toHaveURL(/\/dwhub\/leads\?atribuicao=EXPIRADO&credito=RECUSADO$/)
})

/** Site antes da API: sem origem e crédito no `recorte`, a API os ignora, e a tela não os oferece. */
test('com a API da 72, a A02 não oferece a origem nem o crédito, mas segue com os filtros de antes', async ({
	page,
}) => {
	await entrarComoGerente(page)
	await fila(page, false)
	await page.goto('/dwhub/leads?origem=INSTAGRAM')
	await expect(linhas(page)).toHaveCount(3)

	// a barra tem um só "Filtrar": o painel traz Triagem e Atribuição, sem Origem nem Crédito
	await page.locator('[data-slot="filtrar"]').click()
	const painel = page.getByRole('dialog', { name: 'Filtros' })
	await expect(painel.getByText('Triagem', { exact: true })).toBeVisible()
	await expect(painel.getByText('Atribuição', { exact: true })).toBeVisible()
	await expect(painel.getByText('Origem', { exact: true })).toHaveCount(0)
	await expect(painel.getByText('Crédito', { exact: true })).toHaveCount(0)

	// review da #197: o estado completo do envio também é da 76; a API da 72 o descartaria calada
	await expect(painel.getByText('Aguardando aceite', { exact: true })).toBeVisible()
	await expect(painel.getByText('Envio expirado', { exact: true })).toHaveCount(0)
	await expect(painel.getByText('Envio aceito', { exact: true })).toHaveCount(0)
	await expect(painel.getByText('Envio recusado', { exact: true })).toHaveCount(0)
})
