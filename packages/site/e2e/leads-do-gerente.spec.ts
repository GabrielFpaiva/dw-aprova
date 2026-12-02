import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 53 · A aba "Leads" do Gerente: a fila de leads da imobiliária inteira, só leitura, com os vencendo
 * o prazo de contato no topo. `/dwhub/leads` responde por papel: o corretor continua na B02.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const CAMILA = '11111111-1111-4111-8111-111111111111'
const DIEGO = '22222222-2222-4222-8222-222222222222'
const CLIENTE = '33333333-3333-4333-8333-333333333333'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const horasAtras = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString()

const FILA = {
	indicadores: {
		naFila: 3,
		novosNaSemana: 1,
		contatoPendente: 2,
		vencendoOPrazo: 1,
		recuperadosNoMes: 4,
		recuperadosSobreContatados: 50,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 3, NOVO: 1, CONTATO_PENDENTE: 2, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	corretores: [
		{ id: CAMILA, nome: 'Camila Rocha' },
		{ id: DIEGO, nome: 'Diego Barros' },
	],
	leads: [
		{
			id: 'l1',
			clienteId: CLIENTE,
			cliente: 'Ana Paula Moreira',
			cpf: '•••.318.•••-••',
			corretor: 'Camila Rocha',
			motivoDoBloqueio: null,
			esperandoDesdeEm: horasAtras(24 * 5),
			estado: 'CONTATO_PENDENTE',
			vencendoOPrazo: true,
		},
		{
			id: 'l2',
			clienteId: '44444444-4444-4444-8444-444444444444',
			cliente: 'Roberto Nunes Filho',
			cpf: '•••.702.•••-••',
			corretor: 'Diego Barros',
			motivoDoBloqueio: null,
			esperandoDesdeEm: horasAtras(24 * 9),
			estado: 'NOVO',
			vencendoOPrazo: false,
		},
		{
			id: 'l3',
			clienteId: '55555555-5555-4555-8555-555555555555',
			cliente: 'Sandra Lima',
			cpf: '•••.145.•••-••',
			corretor: 'Camila Rocha',
			motivoDoBloqueio: null,
			esperandoDesdeEm: horasAtras(5),
			estado: 'CONTATO_PENDENTE',
			vencendoOPrazo: false,
		},
	],
}

const VAZIA = {
	...FILA,
	indicadores: { ...FILA.indicadores, naFila: 0, contatoPendente: 0, vencendoOPrazo: 0 },
	contagem: { TODOS: 0, NOVO: 0, CONTATO_PENDENTE: 0, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	leads: [],
}

async function entrar(page: Page, papel: 'GERENTE' | 'CORRETOR' | 'CORRESPONDENTE') {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'e2e', nome: 'Gabriel Paiva', papel }))
	// a raiz do Hub de cada papel: o login só precisa terminar numa tela carregada
	await page.route(/\/hub\/(dono|corretor|correspondente)\/visao-geral$/, route =>
		route.fulfill({ status: 500, body: '' }),
	)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

/** Responde a fila e guarda cada caminho pedido, para provar o que foi à API. */
async function fila(page: Page, corpo: (url: URL) => unknown = () => FILA) {
	const pedidos: string[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(`${url.pathname}${url.search}`)
		return json(route, corpo(url))
	})
	return pedidos
}

const linhas = (page: Page) => page.locator('.dwhub-tabela-linha')

test('o Gerente abre Leads pela navbar e vê a fila de todos os corretores, com o vencendo o prazo no topo', async ({
	page,
}) => {
	await entrar(page, 'GERENTE')
	// com `correspondentes` a linha ganha um ⋯ (com "Delegar"): sem menu, "não há botão de corretor" passaria à toa
	await fila(page, () => ({ ...FILA, correspondentes: [] }))

	await page.getByRole('navigation').getByRole('link', { name: 'Leads' }).click()

	await expect(page).toHaveURL(/\/dwhub\/leads$/)
	await expect(page.getByRole('heading', { name: 'Leads para recuperar' })).toBeVisible()
	await expect(linhas(page)).toHaveCount(3)
	const primeira = linhas(page).first()
	await expect(primeira).toContainText('Ana Paula Moreira')
	await expect(primeira).toContainText('Camila Rocha')
	// a linha urgente mantém o selo do estado real e marca a urgência no atributo e na espera (task 125-B3)
	await expect(primeira).toHaveAttribute('data-urgente', '')
	await expect(primeira).toContainText('Contato pendente')
	await expect(primeira).toContainText('prazo era 2 d')
	await expect(primeira).not.toContainText('Vencendo o prazo')
	await expect(linhas(page).nth(1)).not.toHaveAttribute('data-urgente', '')
	await expect(linhas(page).nth(1)).toContainText('Diego Barros')
	await expect(page.getByText('1 vencendo o prazo')).toBeVisible()
	// o subtítulo do painel que saiu é a nota da região da lista, que tem o nome da página (125-D3, C-22)
	await expect(
		page.getByRole('region', { name: 'Leads para recuperar' }).locator('[data-slot="nota-da-lista"]'),
	).toHaveText('Vencendo o prazo de 2 dias primeiro, depois o mais antigo')
	// só leitura: o Gerente vê e não opera (decisão 11). A ausência se prova com o ⋯ da linha aberto
	await primeira.getByRole('button', { name: 'Mais ações para Ana Paula Moreira' }).click()
	await expect(page.getByRole('menuitem', { name: 'Delegar' })).toBeVisible()
	const operar = /Registrar|Marcar contato|Enviar para avaliação|Liberar/
	await expect(page.getByRole('menuitem', { name: operar })).toHaveCount(0)
	await expect(page.getByRole('button', { name: operar })).toHaveCount(0)
})

test('a aba e a busca vão à URL e à API', async ({ page }) => {
	await entrar(page, 'GERENTE')
	const pedidos = await fila(page)
	await page.goto('/dwhub/leads')
	await expect(linhas(page)).toHaveCount(3)

	await page.getByRole('tab', { name: /Novo/ }).click()
	await expect(page).toHaveURL(/\/dwhub\/leads\?estado=NOVO$/)
	await expect.poll(() => pedidos.at(-1)).toBe('/hub/dono/leads?estado=NOVO&ordem=RECENTES&pagina=1')

	await page.getByRole('searchbox', { name: 'Buscar por nome ou CPF' }).fill('Roberto')
	await expect
		.poll(() => pedidos.at(-1))
		.toBe('/hub/dono/leads?estado=NOVO&busca=Roberto&ordem=RECENTES&pagina=1')

	// recarregar mantém o recorte
	await page.reload()
	await expect(page.getByRole('searchbox', { name: 'Buscar por nome ou CPF' })).toHaveValue('Roberto')
})

/** Review da #201: o seletor de corretor saiu, e o `?corretor=` de um link antigo não pode prender a fila. */
test('o corretor de um link antigo não filtra a fila', async ({ page }) => {
	await entrar(page, 'GERENTE')
	const pedidos = await fila(page)
	await page.goto(`/dwhub/leads?estado=NOVO&corretor=${DIEGO}`)
	await expect.poll(() => pedidos.at(-1)).toBe('/hub/dono/leads?estado=NOVO&ordem=RECENTES&pagina=1')
	await expect(page.getByRole('button', { name: 'Todos os corretores' })).toHaveCount(0)
})

/** Review da task 53: a busca que espera a digitação parar não pode desfazer a aba trocada no meio. */
test('trocar a aba enquanto a busca espera mantém as duas, e o espaço digitado fica no campo', async ({
	page,
}) => {
	await entrar(page, 'GERENTE')
	const pedidos = await fila(page)
	await page.goto('/dwhub/leads')
	await expect(linhas(page)).toHaveCount(3)
	const campo = page.getByRole('searchbox', { name: 'Buscar por nome ou CPF' })

	await campo.fill('Ana ')
	await page.getByRole('tab', { name: /Novo/ }).click()

	await expect
		.poll(() => pedidos.at(-1))
		.toBe('/hub/dono/leads?estado=NOVO&busca=Ana&ordem=RECENTES&pagina=1')
	await expect(page).toHaveURL(/\/dwhub\/leads\?estado=NOVO&busca=Ana$/)
	await expect(campo).toHaveValue('Ana ')
})

test('a linha abre o cliente (A04)', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await fila(page)
	await page.route(/\/hub\/admin\/clientes\/[0-9a-f-]+(\/.*)?(\?.*)?$/, route =>
		route.fulfill({ status: 500 }),
	)
	await page.goto('/dwhub/leads')

	// um ponto da linha fora do link do nome; o CPF, que era o alvo, saiu da A02 (alterações de 01/10)
	await linhas(page).first().getByText('Camila Rocha').click()

	await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
})

/**
 * Task 60: o lead da página de captura chega antes do CPF, sem cliente e sem corretor. A linha sai com o
 * nome sem link e travessão no corretor (o CPF saiu da A02 em 01/10), e não leva a lugar nenhum.
 */
test('o lead da captura, sem cliente, sai com o nome sem link e "—" no corretor', async ({ page }) => {
	await entrar(page, 'GERENTE')
	const daCaptura = {
		id: 'l4',
		clienteId: null,
		cliente: 'Carla da Captura',
		cpf: null,
		corretor: null,
		motivoDoBloqueio: null,
		esperandoDesdeEm: horasAtras(2),
		estado: 'NOVO',
		vencendoOPrazo: false,
		origem: 'INSTAGRAM',
	}
	await fila(page, () => ({ ...FILA, leads: [...FILA.leads, daCaptura] }))
	await page.goto('/dwhub/leads')
	await expect(linhas(page)).toHaveCount(4)

	const linha = linhas(page).filter({ hasText: 'Carla da Captura' })
	await expect(linha).toContainText('—')
	await expect(linha.getByRole('link')).toHaveCount(0)
	await expect(linhas(page).filter({ hasText: 'Ana Paula Moreira' }).getByRole('link')).toHaveCount(1)

	await linha.getByText('Carla da Captura').click()
	await expect(page).toHaveURL(/\/dwhub\/leads$/)
})

test('a fila vazia diz que não há lead', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await fila(page, () => VAZIA)

	await page.goto('/dwhub/leads')
	await expect(page.getByText('Nenhum lead na fila.')).toBeVisible()
})

test('a leitura que falha mostra o erro com "Tentar de novo"', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => route.fulfill({ status: 502, body: 'Bad Gateway' }))

	await page.goto('/dwhub/leads')

	await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
	await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
})

test('o corretor continua vendo os leads dele (B02) na mesma rota', async ({ page }) => {
	await entrar(page, 'CORRETOR')
	let doGerente = 0
	await page.route(/\/hub\/dono\/leads/, route => {
		doGerente++
		return route.fulfill({ status: 403, body: '' })
	})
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

	await page.goto('/dwhub/leads')

	await expect(page.getByRole('heading', { name: 'Meus leads' })).toBeVisible()
	expect(doGerente).toBe(0)
})

test('o correspondente não abre Leads', async ({ page }) => {
	await entrar(page, 'CORRESPONDENTE')

	await page.goto('/dwhub/leads')

	await expect(page).toHaveURL(/\/dwhub\/sem-permissao\?pagina=Leads/)
})
