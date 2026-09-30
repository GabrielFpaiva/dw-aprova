import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * A7 da supertask de 29/09 · o carregamento com a forma de cada tela (anexo B, itens 18, 59 e 64).
 *
 * - Com a API lenta, o detalhe mostra o esqueleto de detalhe, e não o genérico de toda tela.
 * - Do esqueleto ao dado, a navbar não remonta: só o corpo troca.
 * - "Tentar de novo" relê a tela sem recarregar a página: a splash não volta.
 * - A escrita relê a tela uma vez só, e o interruptor da C06 não vai e volta.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

async function entrar(page: Page) {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
}

const VISAO_GERAL_DO_CORRETOR = {
	clientes: { total: 0, novosNoPeriodo: 0 },
	negociacoes: { ativas: 0, aguardandoCaixa: 0 },
	precisaDeVoce: { total: 0, vencendoHoje: 0 },
	fila: [],
}

const VISAO_GERAL_DO_GERENTE = {
	equipe: { corretoresAtivos: 0, correspondentesAtivos: 0, convitesPendentes: 0 },
	liberacoes: [],
	desistencias: [],
	pedidosDoTitular: [],
}

const CLIENTES = {
	contagem: { TODOS: 1, EM_NEGOCIACAO: 0, FINANCIAMENTO: 0, CONTRATO_ASSINADO: 0, SEM_NEGOCIACAO: 1 },
	clientes: [
		{
			id: '33333333-3333-4333-8333-333333333333',
			nome: 'Bruno Sales',
			cpf: '123.456.789-00',
			unidade: null,
			corretor: 'Ana Lima',
			correspondente: null,
			atualizadoEm: new Date().toISOString(),
			etapa: 'SEM_NEGOCIACAO',
		},
	],
}

test.beforeEach(async ({ page }) => {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
})

test('com a API lenta, a negociação carrega com o esqueleto de detalhe', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'c1', nome: 'Marina Souza', papel: 'CORRETOR' }),
	)
	await page.route(`${API}/hub/corretor/visao-geral`, route => json(route, VISAO_GERAL_DO_CORRETOR))
	// a leitura da negociação não volta enquanto o teste olha o carregando
	await page.route(`${API}/hub/corretor/negociacoes/**`, () => {})

	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/negociacoes/44444444-4444-4444-8444-444444444444')

	const esqueleto = page.locator('[data-slot="esqueleto"]')
	await expect(esqueleto).toHaveAttribute('data-forma', 'detalhe')
	await expect(esqueleto.locator('.dwhub-esqueleto-entidade')).toBeVisible()
	await expect(esqueleto.locator('.dwhub-esqueleto-abas')).toBeVisible()
	await expect(esqueleto.locator('[data-lateral]')).toBeVisible()
	await expect(page.locator('[data-forma="generica"]')).toHaveCount(0)
	await expect(page.locator('.dwhub-navbar')).toHaveCount(1)
})

test('do esqueleto ao dado, a navbar fica: só o corpo troca', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'd1', nome: 'Ana Lima', papel: 'GERENTE' }))
	await page.route(`${API}/hub/gerente/visao-geral`, route => json(route, VISAO_GERAL_DO_GERENTE))
	let soltar: () => void = () => {}
	const liberada = new Promise<void>(resolver => {
		soltar = resolver
	})
	await page.route(/\/hub\/admin\/clientes(\?.*)?$/, async route => {
		await liberada
		await json(route, CLIENTES)
	})

	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
	await expect(page.locator('[data-slot="esqueleto"]')).toHaveAttribute('data-forma', 'lista')

	// marca o nó da navbar: se ela remontar, o nó novo não tem a marca
	await page.locator('.dwhub-navbar').evaluate(no => no.setAttribute('data-marca', 'do-esqueleto'))
	soltar()
	await expect(page.getByText('Bruno Sales')).toBeVisible()
	await expect(page.locator('[data-slot="esqueleto"]')).toHaveCount(0)
	await expect(page.locator('.dwhub-navbar')).toHaveCount(1)
	await expect(page.locator('.dwhub-navbar')).toHaveAttribute('data-marca', 'do-esqueleto')
})

test('"Tentar de novo" relê a tela sem recarregar a página nem voltar à splash', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'd1', nome: 'Ana Lima', papel: 'GERENTE' }))
	let falhas = 1
	await page.route(`${API}/hub/gerente/visao-geral`, route => {
		if (falhas-- > 0) return json(route, { error: 'ERRO_INESPERADO' }, 500)
		return json(route, VISAO_GERAL_DO_GERENTE)
	})
	let carregamentos = 0
	page.on('load', () => {
		carregamentos++
	})

	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await expect(page.locator('.dwhub-estado-erro')).toBeVisible()
	const antes = carregamentos

	await page.getByRole('button', { name: 'Tentar de novo' }).click()

	await expect(page.locator('.dwhub-estado-erro')).toHaveCount(0)
	await expect(page.locator('.dwhub-indicador').first()).toBeVisible()
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	expect(carregamentos).toBe(antes)
})

const DISPONIBILIDADE = {
	disponivel: true,
	processosAtivos: 3,
	maiorCarga: false,
	concluidosNoMes: 2,
	mediaConcluidosDaEquipe: 2,
	tempoMedioDeAnaliseDias: 4,
	equipe: [{ id: 'r1', nome: 'Rafael Costa', processos: 3, voce: true }],
}

test('a escrita relê a tela uma vez, e o interruptor da C06 não volta ao valor antigo', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'r1', nome: 'Rafael Costa', papel: 'CORRESPONDENTE' }),
	)
	await page.route(`${API}/hub/correspondente/visao-geral`, route =>
		json(route, {
			total: 0,
			indicadores: {
				esperamVoce: { simular: 0, enviar: 0 },
				emAnalise: { total: 0, maisAntigoDesdeEm: null },
				pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
			},
			processos: [],
		}),
	)
	await page.route(`${API}/notificacoes/preferencias`, route =>
		json(route, { emailPorTipo: { PROCESSO_ATRIBUIDO: true }, frequencia: 'IMEDIATO' }),
	)
	let disponivel = true
	let leiturasDepoisDaEscrita: number | null = null
	await page.route(`${API}/hub/correspondente/disponibilidade`, async route => {
		if (leiturasDepoisDaEscrita !== null) {
			leiturasDepoisDaEscrita++
			// a releitura demora: o botão tem que ficar no valor pedido durante ela
			await new Promise(r => setTimeout(r, 600))
		}
		await json(route, { ...DISPONIBILIDADE, disponivel })
	})
	await page.route(`${API}/equipe/r1/disponibilidade`, async route => {
		disponivel = false
		leiturasDepoisDaEscrita = 0
		await json(route, { disponivel: false })
	})

	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/disponibilidade')
	const interruptor = page.getByRole('switch', { name: /Aceitar novos processos/ })
	await expect(interruptor).toBeEnabled()
	await expect(interruptor).toHaveAttribute('aria-checked', 'true')
	// anota cada valor que o interruptor mostra, do clique em diante
	await interruptor.evaluate(no => {
		const valores: string[] = []
		;(window as unknown as { valores: string[] }).valores = valores
		new MutationObserver(() => valores.push(String(no.getAttribute('aria-checked')))).observe(no, {
			attributes: true,
			attributeFilter: ['aria-checked'],
		})
	})
	await interruptor.click()

	// desliga no clique, antes de a releitura (lenta) voltar, e não volta a ligar
	await expect(interruptor).toHaveAttribute('aria-checked', 'false', { timeout: 400 })
	await expect(interruptor).toBeEnabled({ timeout: 5_000 })
	// espera o que viria de uma segunda releitura: não vem
	await page.waitForTimeout(800)
	const valores = await page.evaluate(() => (window as unknown as { valores: string[] }).valores)
	expect(valores).not.toContain('true')
	expect(leiturasDepoisDaEscrita).toBe(1)
})

/**
 * Anexo B, item 57: no F5 tudo ia em fila (sessão, perfil, o mínimo da splash e só então a leitura
 * da tela). A tela monta debaixo da splash assim que o perfil chega, e a leitura dela sai junto.
 */
test('a C06 destaca "Disponibilidade" no menu também quando a leitura falha (task 55)', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'r1', nome: 'Rafael Costa', papel: 'CORRESPONDENTE' }),
	)
	await page.route(`${API}/hub/correspondente/visao-geral`, route =>
		json(route, {
			total: 0,
			indicadores: {
				esperamVoce: { simular: 0, enviar: 0 },
				emAnalise: { total: 0, maisAntigoDesdeEm: null },
				pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
			},
			processos: [],
		}),
	)
	await page.route(`${API}/hub/correspondente/disponibilidade`, route =>
		json(route, { error: 'ERRO_INESPERADO' }, 500),
	)

	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/disponibilidade')
	await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
	await expect(
		page.getByRole('navigation', { name: 'Hub' }).getByRole('link', { name: 'Disponibilidade' }),
	).toHaveAttribute('aria-current', 'page')
})

test('no F5, a leitura da tela sai logo depois do perfil, sem esperar a splash', async ({ page }) => {
	let perfilEm = 0
	let telaEm = 0
	await page.route(`${API}/equipe/me`, async route => {
		await json(route, { id: 'd1', nome: 'Ana Lima', papel: 'GERENTE' })
		perfilEm = Date.now()
	})
	await page.route(`${API}/hub/gerente/visao-geral`, route => {
		telaEm = Date.now()
		return json(route, VISAO_GERAL_DO_GERENTE)
	})
	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await expect(page.locator('.dwhub-indicador').first()).toBeVisible()

	perfilEm = 0
	telaEm = 0
	await page.reload()
	await expect(page.locator('.dwhub-indicador').first()).toBeVisible()
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	expect(telaEm - perfilEm).toBeLessThan(250)
})

/**
 * A tela monta debaixo da splash, inerte: o diálogo que o endereço abre (`?registrar=1`, o
 * "Registrar pedido" da A16) nascia ali e não pegava o foco, que ficava no `body` quando a splash
 * saía. O leitor de tela não o anunciava, e o primeiro Tab caía fora dele.
 */
test('no F5, o diálogo aberto pelo endereço pega o foco quando a splash sai', async ({ page }) => {
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'd1', nome: 'Ana Lima', papel: 'GERENTE' }))
	await page.route(`${API}/hub/gerente/visao-geral`, route => json(route, VISAO_GERAL_DO_GERENTE))
	await page.route(/\/hub\/admin\/pedidos-do-titular\?/, route =>
		json(route, {
			indicadores: {
				abertos: 0,
				aguardandoTitular: 0,
				vencemEmAte3Dias: 0,
				proximoVencimento: null,
				respondidosNoMes: 0,
				recusadosNoMes: 0,
			},
			abas: { TODOS: 0, ABERTOS: 0, AGUARDANDO_TITULAR: 0, RESPONDIDOS: 0, RECUSADOS: 0 },
			pedidos: [],
		}),
	)

	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/pedidos-do-titular?registrar=1')

	const dialogo = page.getByRole('dialog', { name: 'Registrar pedido do titular' })
	await expect(dialogo).toBeVisible()
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	await expect(dialogo).toBeFocused()
})
