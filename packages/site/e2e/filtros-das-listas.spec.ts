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

		// a etapa mora no painel do "Filtrar" (125-A): ele abre, e Esc fecha e devolve o foco ao botão
		const filtrar = page.locator('[data-slot="filtrar"]')
		const painel = page.getByRole('dialog', { name: 'Filtros' })
		await filtrar.click()
		await expect(painel).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(painel).toHaveCount(0)
		await expect(filtrar).toBeFocused()

		await filtrar.click()
		await painel
			.getByRole('group', { name: 'Etapa' })
			.locator('label', { hasText: 'Simulação pronta' })
			.click()
		await expect(page).toHaveURL(/\/dwhub\/clientes\?etapa=SIMULACAO_PRONTA$/)
		await painel.getByRole('button', { name: /^Ver / }).click()
		await expect(painel).toHaveCount(0)
		await expect(filtrar).toContainText('Filtrar (1)')
		await expect(page.getByRole('button', { name: 'Tirar o filtro Etapa: Simulação pronta' })).toBeVisible()
		await expect(page.getByText('Nenhum cliente na etapa "Simulação pronta".')).toBeVisible()
		expect(pedidos).toContain('/hub/corretor/clientes?etapa=SIMULACAO_PRONTA')

		await page.getByRole('searchbox', { name: 'Buscar por nome ou CPF' }).fill('Thiago')
		await expect(page).toHaveURL(/\?etapa=SIMULACAO_PRONTA&busca=Thiago$/)
		await expect(page.getByText('Nenhum cliente com esse nome ou CPF.')).toBeVisible()
		expect(pedidos).toContain('/hub/corretor/clientes?etapa=SIMULACAO_PRONTA&busca=Thiago')

		// recarregar mantém o recorte: a URL é quem guarda
		await page.reload()
		await expect(page.getByRole('button', { name: 'Tirar o filtro Etapa: Simulação pronta' })).toBeVisible()
		await expect(page.getByRole('searchbox', { name: 'Buscar por nome ou CPF' })).toHaveValue('Thiago')

		// o ✕ do chip tira o filtro da URL e deixa a busca
		await page.getByRole('button', { name: 'Tirar o filtro Etapa: Simulação pronta' }).click()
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

/**
 * Matriz de estados da 125-A: a leitura que falha traz a falha sob a mesma barra, e é a mesma barra (o mesmo nó) nos dois
 * estados. Se a árvore do erro fosse outra, a barra remontaria na troca: o painel aberto sumiria e o foco do ✕ do chip
 * e da busca cairia no `body`. A leitura sem filtro lê bem e a com filtro falha: o filtro que a pessoa acabou de pôr
 * derruba a leitura, que é a hora em que ela precisa da barra.
 */
const filtrar = (page: Page) => page.locator('[data-slot="filtrar"]')
const painelDosFiltros = (page: Page) => page.getByRole('dialog', { name: 'Filtros' })
const linhasDaLista = (page: Page) => page.locator('.dwhub-tabela-linha')
const COM_A_LEITURA_FALHA = 'Não foi possível carregar esta tela.'

/** A carteira do Gerente (A03) que lê bem sem o crédito e falha com ele. */
async function carteiraQueFalhaComOCredito(page: Page) {
	await page.route(new RegExp(`^${API}/hub/admin/clientes`), route => {
		if (new URL(route.request().url()).searchParams.get('credito'))
			return route.fulfill({ status: 502, body: 'Bad Gateway' })
		return json(route, {
			contagem: { TODOS: 1, EM_NEGOCIACAO: 0, FINANCIAMENTO: 1, CONTRATO_ASSINADO: 0, SEM_NEGOCIACAO: 0 },
			corretores: [],
			clientes: [
				{
					id: 'g1',
					nome: 'Ana Esperando',
					cpf: '•••.318.•••-••',
					unidade: null,
					corretor: 'Camila Rocha',
					correspondente: null,
					processoId: null,
					atualizadoEm: '2026-09-28T12:00:00.000Z',
					etapa: 'FINANCIAMENTO',
					credito: null,
				},
			],
			recorte: { credito: null },
		})
	})
}

/** A carteira do corretor (B04) que lê bem sem a etapa e falha com ela. */
async function carteiraDoCorretorQueFalhaComAEtapa(page: Page) {
	await page.route(new RegExp(`^${API}/hub/corretor/clientes`), route => {
		if (new URL(route.request().url()).searchParams.has('etapa'))
			return route.fulfill({ status: 502, body: 'Bad Gateway' })
		return json(route, {
			contagem: { TODOS: 1, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 1, SEM_NEGOCIACAO: 0 },
			clientes: [CLIENTE_DO_CORRETOR],
		})
	})
}

test('A03 a leitura que falha com o painel aberto mantém o painel', async ({ page }) => {
	await entrarComo(page, 'GERENTE', 'Gabriel Fernandes')
	await carteiraQueFalhaComOCredito(page)
	await page.goto('/dwhub/clientes')
	await expect(linhasDaLista(page)).toHaveCount(1)

	await filtrar(page).click()
	const painel = painelDosFiltros(page)
	await expect(painel).toBeVisible()
	// o nó do painel de agora: se a barra remontar, o painel que sobra é outro (ou nenhum)
	await painel.evaluate(el => {
		el.dataset.marca = 'o-mesmo'
	})
	await painel.getByText('Aguardando análise de crédito', { exact: true }).click()

	// a leitura do recorte novo falha com o painel aberto: a falha aparece sob a barra, e o painel fica
	await expect(page.locator('.dwhub-estado-erro')).toContainText(COM_A_LEITURA_FALHA)
	await expect(painel).toBeVisible()
	await expect(painel).toHaveAttribute('data-marca', 'o-mesmo')
	await expect(painel).toContainText('Não foi possível contar')
	await expect(painel.getByRole('radio', { name: 'Aguardando análise de crédito' })).toBeChecked()
	await expect(painel.getByRole('radio', { name: 'Aguardando análise de crédito' })).toBeFocused()
	await expect(filtrar(page)).toHaveAttribute('aria-expanded', 'true')

	// e o painel segue funcionando: desfazer a escolha por ele traz a lista de volta, ainda com o painel aberto
	await painel.getByText('Todo crédito', { exact: true }).click()
	await expect(linhasDaLista(page)).toHaveCount(1)
	await expect(painel).toHaveAttribute('data-marca', 'o-mesmo')
	await expect(painel).not.toContainText('Não foi possível contar')
})

/**
 * A escolha no painel não se desfaz enquanto a lista relê: a carteira de antes fica à vista (a barra do topo avisa), e o
 * crédito que a pessoa acabou de escolher continua marcado, no painel e no chip, até a resposta chegar.
 */
test('D04 durante a releitura o crédito escolhido continua marcado', async ({ page }) => {
	await entrarComo(page, 'GERENTE', 'Gabriel Fernandes')
	let solta: () => void = () => {}
	const soltura = new Promise<void>(resolve => {
		solta = resolve
	})
	let seguraram = 0
	const cliente = (id: string, nome: string, credito: string | null) => ({
		id,
		nome,
		cpf: '•••.318.•••-••',
		unidade: null,
		corretor: 'Camila Rocha',
		correspondente: null,
		processoId: null,
		atualizadoEm: '2026-09-28T12:00:00.000Z',
		etapa: 'FINANCIAMENTO',
		credito,
	})
	const todos = [cliente('g1', 'Ana Esperando', 'AGUARDANDO_ANALISE'), cliente('g2', 'Bruno na Caixa', null)]
	await page.route(new RegExp(`^${API}/hub/admin/clientes`), async route => {
		const credito = new URL(route.request().url()).searchParams.get('credito')
		if (credito) {
			seguraram++
			await soltura
		}
		const clientes = credito ? todos.filter(c => c.credito === credito) : todos
		return json(route, {
			contagem: {
				TODOS: clientes.length,
				EM_NEGOCIACAO: 0,
				FINANCIAMENTO: clientes.length,
				CONTRATO_ASSINADO: 0,
				SEM_NEGOCIACAO: 0,
			},
			corretores: [],
			clientes,
			recorte: { credito },
		})
	})
	try {
		await page.goto('/dwhub/clientes')
		await expect(linhasDaLista(page)).toHaveCount(2)

		await filtrar(page).click()
		const painel = painelDosFiltros(page)
		await painel.getByText('Aguardando análise de crédito', { exact: true }).click()
		await expect(page).toHaveURL(/\/dwhub\/clientes\?credito=AGUARDANDO_ANALISE$/)
		// a resposta do pedido novo está em voo, e a carteira de antes segue à vista
		await expect.poll(() => seguraram).toBe(1)
		await expect(linhasDaLista(page)).toHaveCount(2)

		await expect(painel.getByRole('radio', { name: 'Aguardando análise de crédito' })).toBeChecked()
		await expect(painel.getByRole('radio', { name: 'Todo crédito' })).not.toBeChecked()
		await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
		await expect(painel).toHaveCount(0)
		await expect(
			page.getByRole('button', { name: 'Tirar o filtro Crédito: Aguardando análise de crédito' }),
		).toBeVisible()
		await expect(filtrar(page)).toContainText('Filtrar (1)')
		await expect(linhasDaLista(page)).toHaveCount(2)

		solta()
		await expect(linhasDaLista(page)).toHaveCount(1)
		await expect(
			page.getByRole('button', { name: 'Tirar o filtro Crédito: Aguardando análise de crédito' }),
		).toBeVisible()
		await expect(filtrar(page)).toContainText('Filtrar (1)')
		await filtrar(page).click()
		await expect(painel.getByRole('radio', { name: 'Aguardando análise de crédito' })).toBeChecked()
	} finally {
		solta()
	}
})

test('B04 o ✕ do chip na tela de erro deixa o foco no Filtrar', async ({ page }) => {
	await entrarComo(page, 'CORRETOR', 'Marina Souza')
	await carteiraDoCorretorQueFalhaComAEtapa(page)
	await page.goto('/dwhub/clientes')
	await expect(linhasDaLista(page)).toHaveCount(1)

	await filtrar(page).click()
	const painel = painelDosFiltros(page)
	await painel.getByRole('group', { name: 'Etapa' }).locator('label', { hasText: 'Simulação pronta' }).click()
	await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
	await expect(painel).toHaveCount(0)
	await expect(page.locator('.dwhub-estado-erro')).toContainText(COM_A_LEITURA_FALHA)
	const chip = page.getByRole('button', { name: 'Tirar o filtro Etapa: Simulação pronta' })
	await expect(chip).toBeVisible()

	// o ✕ do único chip leva o foco ao "Filtrar", e a lista que volta (a leitura sem filtro está no cache) não o tira de lá
	await chip.click()
	await expect(page).toHaveURL(/\/dwhub\/clientes$/)
	await expect(linhasDaLista(page)).toHaveCount(1)
	await expect(page.locator('.dwhub-estado-erro')).toHaveCount(0)
	await expect(filtrar(page)).toBeFocused()
})

/**
 * A primeira leitura da tela já traz o filtro da URL e falha: não há lista antes, e o ✕ do chip leva a leitura sem
 * filtro por um `carregando` (ela não está no cache) antes da lista. O `carregando` que vem depois de a barra ter
 * aparecido usa a mesma raiz da falha e da lista, ou a barra remontaria e o foco cairia no `body`.
 */
test('B04 o ✕ do chip quando a primeira leitura falha deixa o foco no Filtrar', async ({ page }) => {
	await entrarComo(page, 'CORRETOR', 'Marina Souza')
	await page.route(new RegExp(`^${API}/hub/corretor/clientes`), async route => {
		if (new URL(route.request().url()).searchParams.has('etapa'))
			return route.fulfill({ status: 502, body: 'Bad Gateway' })
		// devagar o bastante para o `carregando` ficar à vista
		await new Promise(resolve => setTimeout(resolve, 600))
		return json(route, {
			contagem: { TODOS: 1, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 1, SEM_NEGOCIACAO: 0 },
			clientes: [CLIENTE_DO_CORRETOR],
		})
	})
	await page.goto('/dwhub/clientes?etapa=SIMULACAO_PRONTA')
	await expect(page.locator('.dwhub-estado-erro')).toContainText(COM_A_LEITURA_FALHA)
	const chip = page.getByRole('button', { name: 'Tirar o filtro Etapa: Simulação pronta' })
	await expect(chip).toBeVisible()
	// o nó do "Filtrar" de agora: se a barra remontar, o que sobra é outro
	await filtrar(page).evaluate(el => {
		el.dataset.marca = 'o-mesmo'
	})

	await chip.click()
	await expect(page).toHaveURL(/\/dwhub\/clientes$/)
	await expect(filtrar(page)).toBeFocused()
	await expect(linhasDaLista(page)).toHaveCount(1)
	await expect(page.locator('.dwhub-estado-erro')).toHaveCount(0)
	await expect(filtrar(page)).toBeFocused()
	await expect(filtrar(page)).toHaveAttribute('data-marca', 'o-mesmo')
})
