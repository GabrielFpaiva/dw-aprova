import { expect, type Locator, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 130.1 · A esteira de leads da Gerente em `/dwhub/leads`, ligada à API. O caso com o banco de verdade (agendar a
 * visita move o cartão) está em `e2e/api-real/esteira.spec.ts`.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const MARCOS = '11111111-1111-4111-8111-111111111111'
const COLUNAS = [
	['TRIAGEM', 'triagem'],
	['CORRETOR', 'corretores'],
	['VISITA', 'visita'],
	['CREDITO', 'credito'],
	['CONTRATO', 'contrato'],
] as const

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

/** 40 pessoas na Triagem e 5 em cada uma das outras, cortadas pelo que a URL pede. */
function quadro(url: URL) {
	const colunas = COLUNAS.map(([coluna, chave]) => {
		const agora = coluna === 'TRIAGEM' ? 40 : 5
		const cartoes = Array.from(
			{ length: Math.min(agora, Number(url.searchParams.get(chave) ?? 3)) },
			(_, i) => ({
				id: `${coluna}-${i}`,
				nome: `${coluna} ${i}`,
				origem: { canal: 'INSTAGRAM', campanha: null, anuncio: null },
				corretor: coluna === 'TRIAGEM' ? null : { id: MARCOS, nome: 'Marcos Andrade' },
				motivo: coluna === 'CONTRATO' ? 'ASSINOU' : 'CHEGOU',
				desde: new Date().toISOString(),
				venceEm: null,
				parado: false,
				quando: null,
				quantidade: null,
				etapa: null,
			}),
		)
		return [coluna, { agora, noMes: agora, cartoes }]
	})
	return {
		agora: new Date().toISOString(),
		contratosNoMes: 5,
		meta: 12,
		parados: 4,
		colunas: Object.fromEntries(colunas),
		corretores: [{ id: MARCOS, nome: 'Marcos Andrade' }],
	}
}

/** Entra e guarda a consulta de cada leitura da esteira e da Lista. */
async function entrar(page: Page, papel: 'GERENTE' | 'CORRETOR', { modoCorretor = false } = {}) {
	const lidas: { esteira: URLSearchParams[]; lista: URLSearchParams[] } = { esteira: [], lista: [] }
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, {
			id: 'e2e',
			nome: 'Bia Costa',
			papel: modoCorretor ? 'CORRETOR' : papel,
			podeAtuarComoCorretor: modoCorretor,
			noModoCorretor: modoCorretor,
		}),
	)
	await page.route(/\/hub\/(dono|corretor)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/hub\/gerente\/esteira(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		lidas.esteira.push(url.searchParams)
		return json(route, quadro(url))
	})
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		lidas.lista.push(new URL(route.request().url()).searchParams)
		return json(route, LISTA)
	})
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route =>
		json(route, {
			indicadores: { naFila: 0, contatoPendente: 0, recuperadosNoMes: 0, recuperadosSobreContatados: null },
			prazoDeContatoDias: 2,
			contagem: { ...LISTA.contagem, SEM_POSSIBILIDADE: 0 },
			leads: [],
			enviados: [],
		}),
	)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('bia@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
	return lidas
}

const LISTA = {
	indicadores: {
		naFila: 0,
		novosNaSemana: 0,
		contatoPendente: 0,
		vencendoOPrazo: 0,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: null,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 0, NOVO: 0, CONTATO_PENDENTE: 0, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	corretores: [],
	leads: [],
}

const cartoes = (page: Page, coluna: string) =>
	page.getByRole('region', { name: coluna, exact: true }).getByRole('listitem')
const abas = (page: Page) => page.getByRole('navigation', { name: 'Telas de leads' })
/** Onde as abas estão, com a entrada do corpo (`ENTRADA_DO_CORPO`, 8 px de deslize a cada rota) já terminada. */
async function lugarDasAbas(page: Page) {
	await expect(page.locator('.dwhub-tela-corpo')).toHaveCSS('transform', 'none')
	return abas(page).boundingBox()
}
const consulta = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams)

test('"mais N" soma 20 à coluna e continua aberto na releitura de 30 s', async ({ page }) => {
	const { esteira } = await entrar(page, 'GERENTE')
	await page.clock.install()
	await page.goto('/dwhub/leads')
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)

	await page.getByRole('button', { name: 'mais 37 em Triagem' }).click()
	await expect(cartoes(page, 'Triagem')).toHaveCount(23)
	await expect(cartoes(page, 'Visita')).toHaveCount(3)
	expect(consulta(page)).toEqual({ triagem: '23' })

	const antes = esteira.length
	await page.clock.fastForward(31_000)
	await expect.poll(() => esteira.length).toBeGreaterThan(antes)
	expect(esteira.at(-1)?.get('triagem')).toBe('23')
	await expect(cartoes(page, 'Triagem')).toHaveCount(23)

	await page.getByRole('button', { name: 'mais 17 em Triagem' }).click()
	await expect(cartoes(page, 'Triagem')).toHaveCount(40)
})

test('o último "mais N" some e o foco vai para a coluna, sem rolar a tela', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads')
	await page.getByRole('button', { name: 'mais 37 em Triagem' }).press('Enter')
	const ultimo = page.getByRole('button', { name: 'mais 17 em Triagem' })
	await expect(ultimo).toBeFocused()

	const rolagem = await page.evaluate(() => window.scrollY)
	await ultimo.press('Enter')
	await expect(cartoes(page, 'Triagem')).toHaveCount(40)
	await expect(ultimo).toHaveCount(0)
	await expect(page.getByRole('region', { name: 'Triagem', exact: true })).toBeFocused()
	expect(await page.evaluate(() => window.scrollY)).toBe(rolagem)
})

test('trocar o filtro ou o mês fecha as colunas abertas', async ({ page }) => {
	const { esteira } = await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads?triagem=23&visita=23')
	await expect(cartoes(page, 'Triagem')).toHaveCount(23)

	await page.locator('[data-slot="filtrar"]').click()
	const painel = page.getByRole('dialog', { name: 'Filtros' })
	await painel.getByText('Marcos Andrade', { exact: true }).click()
	await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	expect(consulta(page)).toEqual({ corretor: MARCOS })
	expect(esteira.at(-1)?.get('corretor')).toBe(MARCOS)

	await page.getByRole('button', { name: 'mais 37 em Triagem' }).click()
	await expect(cartoes(page, 'Triagem')).toHaveCount(23)
	await page.getByRole('button', { name: /Escolher o mês/ }).click()
	await page.getByRole('option').nth(1).click()
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	expect(Object.keys(consulta(page)).sort()).toEqual(['corretor', 'mes'])
})

test('o link antigo com filtro vai para a Lista sem ler a esteira, e o Voltar não cai nele', async ({
	page,
}) => {
	const { esteira, lista } = await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads?estado=NOVO&triagem=NAO_TRIADO')
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista\?estado=NOVO&triagem=NAO_TRIADO$/)
	await expect(abas(page).getByRole('link', { name: 'Lista' })).toHaveAttribute('aria-current', 'page')
	await expect.poll(() => lista.at(-1)?.toString()).toContain('triagem=NAO_TRIADO')
	expect(lista.at(-1)?.get('estado')).toBe('NOVO')
	expect(esteira).toHaveLength(0)

	await page.goBack()
	await expect(page).toHaveURL(/\/dwhub$/)
})

test('o corretor, e a Gerente no modo corretor, seguem na B02', async ({ browser }) => {
	for (const modoCorretor of [false, true]) {
		const page = await browser.newPage()
		const { esteira } = await entrar(page, 'CORRETOR', { modoCorretor })
		await page.goto('/dwhub/leads')
		await expect(page.getByRole('heading', { level: 1, name: 'Meus leads' })).toBeVisible()
		await expect(abas(page)).toHaveCount(0)
		expect(esteira).toHaveLength(0)
		await page.close()
	}
})

for (const [quem, modoCorretor] of [
	['o corretor', false],
	['a Gerente no modo corretor', true],
] as const) {
	test(`na Lista, ${quem} vai para a B02, sem ler a fila da Gerente`, async ({ page }) => {
		const { lista } = await entrar(page, 'CORRETOR', { modoCorretor })
		await page.goto('/dwhub/leads/lista?estado=NOVO&triagem=NAO_TRIADO')
		await expect(page.getByRole('heading', { level: 1, name: 'Meus leads' })).toBeVisible()
		await expect(page).toHaveURL(/\/dwhub\/leads$/)
		expect(lista).toHaveLength(0)
		await page.goBack()
		await expect(page).toHaveURL(/\/dwhub$/)
	})
}

test('o aviso do envio aberto pela Lista no modo corretor leva só o lead à B02 (task 130.7)', async ({
	page,
}) => {
	const lead = '22222222-2222-4222-8222-222222222222'
	await entrar(page, 'CORRETOR', { modoCorretor: true })
	// a B02 tira o `?lead=` da URL assim que atende o aviso: olhar depois do `goto` às vezes chegava tarde
	const comOLead = page.waitForURL(new RegExp(`/dwhub/leads\\?lead=${lead}$`), { waitUntil: 'commit' })
	await page.goto(`/dwhub/leads/lista?lead=${lead}&triagem=NAO_TRIADO`)
	await comOLead
})

/** Segura a resposta da rota até soltar. */
async function segurar(page: Page, rota: RegExp, corpo: (url: URL) => unknown) {
	let soltar = () => {}
	const solta = new Promise<void>(ok => {
		soltar = ok
	})
	await page.route(rota, async route => {
		await solta
		await json(route, corpo(new URL(route.request().url())))
	})
	return soltar
}
const ROTA_DA_ESTEIRA = /\/hub\/gerente\/esteira(\?.*)?$/
const ROTA_DA_LISTA = /\/hub\/dono\/leads(\?.*)?$/

test('as abas não somem nem saem do lugar enquanto a Lista carrega ou falha', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await entrar(page, 'GERENTE')
	const soltar = await segurar(page, ROTA_DA_LISTA, () => LISTA)
	await page.goto('/dwhub/leads')
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	const naEsteira = await lugarDasAbas(page)

	await abas(page).getByRole('link', { name: 'Lista' }).click()
	await expect(page).toHaveURL(/\/lista$/)
	await expect(page.locator('[data-slot="esqueleto"]')).toBeVisible()
	await expect(page.getByRole('heading', { level: 1, name: 'Leads', exact: true })).toBeVisible()
	expect(await lugarDasAbas(page)).toEqual(naEsteira)
	await expect(page.locator('.dwhub-cabecalho')).toHaveCount(1)
	soltar()
	await expect(page.getByRole('region', { name: 'Leads para recuperar' })).toBeVisible()
	expect(await lugarDasAbas(page)).toEqual(naEsteira)

	await page.route(ROTA_DA_LISTA, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/leads/lista?estado=NOVO')
	await expect(page.locator('.dwhub-estado-erro')).toBeVisible()
	expect(await lugarDasAbas(page)).toEqual(naEsteira)
})

test('com a leitura falhada, o filtro e o mês continuam à mão e se desfazem', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await page.route(ROTA_DA_ESTEIRA, route => {
		const url = new URL(route.request().url())
		return url.searchParams.has('canal') ? route.fulfill({ status: 500, body: '' }) : json(route, quadro(url))
	})
	await page.goto(`/dwhub/leads?canal=SITE&corretor=${MARCOS}`)
	await expect(page.locator('.dwhub-estado-erro')).toBeVisible()
	await expect(page.getByRole('button', { name: /Escolher o mês/ })).toBeVisible()
	await expect(page.getByText('Fora da equipe')).toHaveCount(0)

	await page.getByRole('button', { name: /Tirar o filtro Origem/ }).click()
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	expect(consulta(page)).toEqual({ corretor: MARCOS })
})

test('o que se digita no "Novo lead" não se perde quando a leitura falha', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await page.route(ROTA_DA_ESTEIRA, route => {
		const url = new URL(route.request().url())
		return url.searchParams.has('canal') ? route.fulfill({ status: 500, body: '' }) : json(route, quadro(url))
	})
	await page.goto('/dwhub/leads')
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	await page.getByRole('button', { name: 'Novo lead' }).click()
	const nome = page.getByRole('dialog').getByRole('textbox', { name: /Nome/ })
	await nome.fill('Joana Prado')

	// como o Voltar do navegador, com o diálogo aberto
	await page.evaluate(() => history.pushState(null, '', '?canal=SITE'))
	await expect(page.locator('.dwhub-estado-erro')).toHaveCount(1)
	await expect(nome).toHaveValue('Joana Prado')
})

test('os tempos e o mês corrente seguem o relógio do servidor, e não o do aparelho', async ({ page }) => {
	await entrar(page, 'GERENTE')
	const servidor = new Date(Date.now() + 40 * 86_400_000)
	await page.route(ROTA_DA_ESTEIRA, route => {
		const lido = quadro(new URL(route.request().url()))
		const [cartao] = lido.colunas.TRIAGEM.cartoes
		cartao.desde = new Date(servidor.getTime() - 2 * 86_400_000).toISOString()
		cartao.parado = true
		return json(route, { ...lido, agora: servidor.toISOString() })
	})
	await page.goto('/dwhub/leads')
	await expect(cartoes(page, 'Triagem').first()).toContainText('Espera há 2 dias')
	const mes = new Intl.DateTimeFormat('pt-BR', {
		month: 'long',
		year: 'numeric',
		timeZone: 'America/Fortaleza',
	}).format(servidor)
	await expect(page.getByRole('button', { name: `Escolher o mês: ${mes}` })).toBeVisible()
})

test('o erro mostra as abas e tenta de novo', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await page.route(/\/hub\/gerente\/esteira(\?.*)?$/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/leads')
	await expect(page.locator('.dwhub-estado-erro')).toBeVisible()
	await expect(abas(page)).toBeVisible()

	await page.unroute(/\/hub\/gerente\/esteira(\?.*)?$/)
	await page.route(/\/hub\/gerente\/esteira(\?.*)?$/, route =>
		json(route, quadro(new URL(route.request().url()))),
	)
	await page.getByRole('button', { name: 'Tentar de novo' }).click()
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
})

test('com a API de antes, sem a rota, a tela tenta de novo no botão e sozinha', async ({ page }) => {
	await entrar(page, 'GERENTE')
	let publicada = false
	let lidas = 0
	await page.route(ROTA_DA_ESTEIRA, route => {
		lidas++
		return publicada
			? json(route, quadro(new URL(route.request().url())))
			: route.fulfill({ status: 404, body: '404 Not Found' })
	})
	await page.clock.install()
	await page.goto('/dwhub/leads')
	await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')

	const antes = lidas
	await page.getByRole('button', { name: 'Tentar de novo' }).click()
	await expect.poll(() => lidas).toBeGreaterThan(antes)
	await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()

	publicada = true
	await page.clock.fastForward(31_000)
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
})

test('a 1440 px, as abas ficam no mesmo lugar nas duas telas', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads')
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	const naEsteira = await lugarDasAbas(page)

	await abas(page).getByRole('link', { name: 'Lista' }).click()
	await expect(page.getByRole('region', { name: 'Leads para recuperar' })).toBeVisible()
	expect(naEsteira).not.toBeNull()
	expect(await lugarDasAbas(page)).toEqual(naEsteira)
})

test('a 390 px, o Leads sem nada na URL abre a Lista, sem ler a esteira (Gabriel, 28/12)', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 })
	const { esteira } = await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads')
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
	expect(esteira).toHaveLength(0)
})

test('a 390 px, uma etapa por vez, sem reler a API ao trocar nem passar da largura', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	const { esteira } = await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads?etapa=triagem')
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)

	const etapas = page.getByRole('navigation', { name: 'Etapa à vista' })
	const naVista = page.locator('.dwhub-esteira-coluna:visible')
	const sobra = () =>
		page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
	await expect(etapas.getByRole('button', { name: 'Triagem 40' })).toHaveAttribute('aria-current', 'true')
	await expect(naVista).toHaveCount(1)
	await expect(abas(page)).toBeHidden()
	await expect(page.locator('[data-slot="barra-de-filtros"]')).toBeHidden()
	expect(await sobra()).toBe(0)

	const lidas = esteira.length
	for (const etapa of ['Corretor', 'Visita', 'Crédito', 'Contrato']) {
		const botao = etapas.getByRole('button', { name: `${etapa} 5` })
		await botao.click()
		await expect(botao).toHaveAttribute('aria-current', 'true')
		await expect(naVista).toHaveCount(1)
		await expect(naVista).toHaveAttribute('aria-label', etapa)
		await expect(cartoes(page, etapa)).toHaveCount(3)
		expect(await sobra()).toBe(0)
	}
	expect(consulta(page)).toEqual({ etapa: 'contrato' })
	expect(esteira).toHaveLength(lidas)

	// a etapa da URL abre à vista, com a barra rolada até ela e a página parada
	await page.reload()
	await expect(cartoes(page, 'Contrato')).toHaveCount(3)
	await expect(etapas.getByRole('button', { name: 'Contrato 5' })).toBeInViewport({ ratio: 1 })
	expect(await sobra()).toBe(0)
	expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('a 390 px, a etapa escolhida continua ao abrir Clientes pelo menu e voltar', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads?etapa=triagem')
	const visita = page.getByRole('button', { name: 'Visita 5' })
	await visita.click()
	await expect(visita).toHaveAttribute('aria-current', 'true')

	const navbar = page.getByRole('navigation', { name: 'Hub' })
	await navbar.getByRole('button', { name: /menu$/ }).click()
	await navbar.getByRole('link', { name: 'Clientes' }).click()
	await expect(page).toHaveURL(/\/dwhub\/clientes$/)
	await expect(visita).toHaveCount(0)
	await page.goBack()

	await expect(cartoes(page, 'Visita')).toHaveCount(3)
	await expect(visita).toHaveAttribute('aria-current', 'true')
	await expect(visita).toBeInViewport({ ratio: 1 })
	expect(consulta(page)).toEqual({ etapa: 'visita' })
})

test('a 390 px, "Limpar" tira os três filtros, fica na etapa e não perde o foco', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	const { esteira } = await entrar(page, 'GERENTE')
	await page.goto(`/dwhub/leads?etapa=visita&corretor=${MARCOS}&canal=SITE&mes=2026-01`)
	await expect(cartoes(page, 'Visita')).toHaveCount(3)
	await page.getByRole('button', { name: 'Limpar', exact: true }).click()

	await expect(page.getByText('Filtro ativo')).toHaveCount(0)
	expect(consulta(page)).toEqual({ etapa: 'visita' })
	await expect.poll(() => esteira.at(-1)?.toString()).toBe('')
	await expect(page.getByRole('button', { name: 'Visita 5' })).toBeFocused()
})

test('a 390 px, "Limpar" depois da leitura falhada leva o foco ao título, e não ao começo da página', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await entrar(page, 'GERENTE')
	const canais: (string | null)[] = []
	await page.route(ROTA_DA_ESTEIRA, route => {
		const url = new URL(route.request().url())
		canais.push(url.searchParams.get('canal'))
		return url.searchParams.has('canal') ? route.fulfill({ status: 500, body: '' }) : json(route, quadro(url))
	})
	await page.goto('/dwhub/leads?canal=SITE')
	await expect(page.locator('.dwhub-estado-erro')).toBeVisible()
	expect(canais.at(-1)).toBe('SITE')
	const antes = canais.length
	await page.getByRole('button', { name: 'Limpar', exact: true }).click()

	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	expect(canais[antes]).toBeNull()
	await expect(page.getByRole('heading', { level: 1, name: 'Leads' })).toBeFocused()
})

/** Como a API manda o lead que está com o Marcos pela distribuição automática. */
const comADistribuicao = (id: string) => ({
	id,
	nome: id.replace('-', ' '),
	responsavel: null,
	envio: {
		situacao: 'AGUARDANDO',
		corretor: 'Marcos Andrade',
		expiraEm: new Date(Date.now() + 240_000).toISOString(),
		distribuicao: { tentativa: 1, de: 3 },
	},
})
const AVISO_DA_DISTRIBUICAO = 'Este lead está com Marcos Andrade pela distribuição automática.'

/**
 * A esteira com os campos do envio (task 130.2); `naTriagem` muda os cartões da Triagem de cada leitura. Em Corretor, os
 * três esperam o aceite, e só os de `comADistribuicao` podem ser enviados.
 */
async function comEnvio(page: Page) {
	const fila = {
		pessoas: 40,
		naTriagem: (cartoes: { id: string; nome: string }[]) => cartoes,
		comADistribuicao: [] as ReturnType<typeof comADistribuicao>[],
	}
	const pedidos: unknown[] = []
	await page.setViewportSize({ width: 390, height: 844 })
	const { esteira } = await entrar(page, 'GERENTE')
	const corpo = (url: URL) => {
		const lido = quadro(url)
		const { TRIAGEM: triagem, CORRETOR: corretor } = lido.colunas
		return {
			...lido,
			colunas: {
				...lido.colunas,
				TRIAGEM: {
					...triagem,
					agora: fila.pessoas,
					cartoes: fila.naTriagem(triagem.cartoes).map(c => ({ ...c, podeEnviar: true })),
				},
				CORRETOR: {
					...corretor,
					cartoes: corretor.cartoes.map((c: { id: string }) => ({
						...c,
						motivo: 'ESPERA_ACEITE',
						podeEnviar: fila.comADistribuicao.some(l => l.id === c.id),
					})),
				},
			},
			comADistribuicao: fila.comADistribuicao,
			paraEnviar: [{ id: MARCOS, nome: 'Marcos Andrade', email: 'marcos@dwaprova.com.br' }],
			voce: { id: 'e2e', nome: 'Bia Costa', email: 'bia@dwaprova.com.br' },
		}
	}
	await page.route(ROTA_DA_ESTEIRA, route => {
		const url = new URL(route.request().url())
		esteira.push(url.searchParams)
		return json(route, corpo(url))
	})
	await page.route(`${API}/leads/TRIAGEM-0/envios`, route => {
		pedidos.push(route.request().postDataJSON())
		fila.pessoas = 39
		fila.naTriagem = cartoes => cartoes.slice(1)
		return json(route, { envioId: 'e1', expiraEm: new Date(Date.now() + 300_000).toISOString() }, 201)
	})
	return { fila, pedidos, esteira, corpo }
}
const botaoDeEnviar = (page: Page) =>
	page.getByRole('button', { name: 'Enviar ao corretor o lead TRIAGEM 0', exact: true })
const dialogoDeEnvio = (page: Page) => page.getByRole('dialog', { name: 'Enviar lead' })

test('a 390 px, a Gerente envia o lead sem sair da esteira', async ({ page }) => {
	const { pedidos } = await comEnvio(page)
	await page.goto('/dwhub/leads?etapa=triagem')
	await botaoDeEnviar(page).click()

	const dialogo = dialogoDeEnvio(page)
	await expect(dialogo).toContainText('TRIAGEM 0 · sem corretor')
	await dialogo.getByText('Marcos Andrade · marcos@dwaprova.com.br').click()
	await dialogo.getByRole('button', { name: 'Enviar lead' }).click()

	const aviso = page.getByText('Lead enviado a Marcos Andrade. Ele tem 5 minutos para aceitar.')
	await expect(aviso).toBeVisible()
	await expect(dialogo).toHaveCount(0)
	expect(pedidos).toEqual([{ corretorId: MARCOS, responsavelEsperadoId: null }])
	await expect(botaoDeEnviar(page)).toHaveCount(0)
	await expect(page).toHaveURL(/\/dwhub\/leads\?etapa=triagem$/)
	await expect(page.getByRole('button', { name: 'Triagem 39' })).toHaveAttribute('aria-current', 'true')
	await expect(page.getByRole('region', { name: 'Triagem', exact: true })).toBeFocused()

	// o aviso fica acima do "+", e não atrás dele
	const mais = await page.getByRole('button', { name: 'Novo lead' }).boundingBox()
	await expect
		.poll(async () => {
			const lugar = await aviso.boundingBox()
			return lugar && mais ? lugar.y + lugar.height <= mais.y : null
		})
		.toBe(true)
})

test('a 390 px, em Corretor, só o lead que está com a distribuição automática tem o botão, e o envio avisa', async ({
	page,
}) => {
	const { fila } = await comEnvio(page)
	fila.comADistribuicao = [comADistribuicao('CORRETOR-0')]
	const pedidos: unknown[] = []
	await page.route(`${API}/leads/CORRETOR-0/envios`, route => {
		pedidos.push(route.request().postDataJSON())
		fila.comADistribuicao = []
		return json(route, { envioId: 'e1', expiraEm: new Date(Date.now() + 300_000).toISOString() }, 201)
	})
	await page.goto('/dwhub/leads?etapa=corretor')
	await expect(cartoes(page, 'Corretor')).toHaveCount(3)
	// os outros dois são envio da gerente, ainda no prazo
	const botao = cartoes(page, 'Corretor').getByRole('button')
	await expect(botao).toHaveCount(1)
	await expect(botao).toHaveAccessibleName('Enviar ao corretor o lead CORRETOR 0')
	expect((await botao.boundingBox())?.height).toBeGreaterThanOrEqual(44)
	await botao.click()

	const dialogo = dialogoDeEnvio(page)
	await expect(dialogo).toContainText('CORRETOR 0 · sem corretor')
	await expect(dialogo).toContainText(AVISO_DA_DISTRIBUICAO)
	await dialogo.getByText('Você (Bia Costa)').click()
	await dialogo.getByRole('button', { name: 'Enviar lead' }).click()

	await expect(page.getByText('O lead agora é seu.')).toBeVisible()
	await expect(dialogo).toHaveCount(0)
	expect(pedidos).toEqual([{ corretorId: 'e2e', responsavelEsperadoId: null }])
	await expect(botao).toHaveCount(0)
	await expect(page.getByRole('region', { name: 'Corretor', exact: true })).toBeFocused()
})

for (const [qual, pessoas] of [
	['inteira', 3],
	['cortada', 40],
] as const) {
	test(`com a Triagem ${qual}, a distribuição leva o lead com o diálogo aberto: ele fica e avisa em 5 s`, async ({
		page,
	}) => {
		const { fila, esteira } = await comEnvio(page)
		fila.pessoas = pessoas
		await page.clock.install()
		await page.goto('/dwhub/leads?etapa=triagem')
		await botaoDeEnviar(page).click()
		await dialogoDeEnvio(page).getByLabel('Buscar corretor').fill('marcos')
		await expect(dialogoDeEnvio(page).getByText(AVISO_DA_DISTRIBUICAO)).toHaveCount(0)

		fila.pessoas = pessoas - 1
		fila.naTriagem = cartoes => cartoes.slice(1)
		fila.comADistribuicao = [comADistribuicao('TRIAGEM-0')]
		await page.clock.fastForward(6_000)
		await expect(dialogoDeEnvio(page).getByText(AVISO_DA_DISTRIBUICAO)).toBeVisible()
		await expect(dialogoDeEnvio(page).getByLabel('Buscar corretor')).toHaveValue('marcos')
		await expect(page.getByText('Este lead mudou')).toHaveCount(0)

		// fechado, a esteira volta a reler a cada 30 s; a espera é a das leituras que ainda chegam
		await dialogoDeEnvio(page).getByRole('button', { name: 'Cancelar' }).click()
		await expect(dialogoDeEnvio(page)).toHaveCount(0)
		await page.waitForTimeout(500)
		const antes = esteira.length
		await page.clock.fastForward(12_000)
		await page.waitForTimeout(500)
		expect(esteira).toHaveLength(antes)
		await page.clock.fastForward(20_000)
		await expect.poll(() => esteira.length).toBeGreaterThan(antes)
	})
}

test('a 390 px, o que se toca na esteira tem pelo menos 44 px de altura', async ({ page }) => {
	await comEnvio(page)
	await page.goto('/dwhub/leads?canal=SITE')
	await expect(botaoDeEnviar(page)).toBeVisible()
	const etapas = page.getByRole('navigation', { name: 'Etapa à vista' }).getByRole('button')
	await expect(etapas).toHaveCount(6)
	for (const alvo of [
		...(await etapas.all()),
		botaoDeEnviar(page),
		page.getByRole('button', { name: 'mais 37 em Triagem' }),
		page.getByRole('button', { name: 'Limpar', exact: true }),
	])
		expect((await alvo.boundingBox())?.height, String(alvo)).toBeGreaterThanOrEqual(44)
	await etapas.first().click()
	const verAba = page.getByRole('link', { name: 'Ver a aba Duda' })
	expect((await verAba.boundingBox())?.height).toBeGreaterThanOrEqual(44)
})

test('a 390 px, no fim da rolagem, o "+" não cobre o último cartão nem o "mais N"', async ({ page }) => {
	const { fila } = await comEnvio(page)
	// baixa, para a coluna passar da tela também com três cartões
	await page.setViewportSize({ width: 390, height: 600 })
	/** Quanto sobra entre o pé do alvo e o topo do "+", com a página no fim. */
	const folga = async (alvo: Locator) => {
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
		expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
		const mais = await page.getByRole('button', { name: 'Novo lead' }).boundingBox()
		const lugar = await alvo.boundingBox()
		return mais && lugar ? mais.y - (lugar.y + lugar.height) : Number.NaN
	}
	await page.goto('/dwhub/leads?etapa=triagem')
	const maisN = page.getByRole('button', { name: 'mais 37 em Triagem' })
	await expect(maisN).toBeVisible()
	expect(await folga(maisN)).toBeGreaterThanOrEqual(0)

	fila.pessoas = 3
	await page.reload()
	await expect(page.getByRole('button', { name: 'Triagem 3', exact: true })).toBeVisible()
	await expect(maisN).toHaveCount(0)
	expect(await folga(cartoes(page, 'Triagem').last())).toBeGreaterThanOrEqual(0)
})

test('o diálogo do envio segue aberto e usável nas releituras, também com o lead fora dos três primeiros', async ({
	page,
}) => {
	const lacos: string[] = []
	page.on('console', m => {
		if (m.text().includes('Maximum update depth')) lacos.push(m.text())
	})
	const { fila, pedidos, esteira } = await comEnvio(page)
	await page.clock.install()
	await page.goto('/dwhub/leads?etapa=triagem')
	await botaoDeEnviar(page).click()
	const busca = dialogoDeEnvio(page).getByLabel('Buscar corretor')
	await busca.fill('marcos')

	const reler = async () => {
		const antes = esteira.length
		await page.clock.fastForward(31_000)
		await expect.poll(() => esteira.length).toBeGreaterThan(antes)
	}
	// a primeira relê a pessoa ainda à vista; a segunda, já fora do corte
	await reler()
	fila.naTriagem = cartoes => cartoes.map((c, i) => ({ ...c, id: `outro-${i}`, nome: `Outra ${i}` }))
	await reler()
	await expect(cartoes(page, 'Triagem').first()).toContainText('Outra 0')
	await expect(busca).toHaveValue('marcos')
	await dialogoDeEnvio(page).getByText('Marcos Andrade · marcos@dwaprova.com.br').click()
	await dialogoDeEnvio(page).getByRole('button', { name: 'Enviar lead' }).click()
	await expect(dialogoDeEnvio(page)).toHaveCount(0)
	expect(pedidos).toEqual([{ corretorId: MARCOS, responsavelEsperadoId: null }])
	expect(lacos).toEqual([])
})

test('o quadro do filtro anterior, ainda à vista, não fecha o diálogo do envio', async ({ page }) => {
	const { fila, esteira, corpo } = await comEnvio(page)
	fila.pessoas = 3
	await page.clock.install()
	await page.goto('/dwhub/leads?canal=SITE')
	await botaoDeEnviar(page).click()
	// a pessoa sai da coluna filtrada, que não é a fila
	fila.pessoas = 2
	fila.naTriagem = cartoes => cartoes.slice(1)
	const antes = esteira.length
	await page.clock.fastForward(31_000)
	await expect.poll(() => esteira.length).toBeGreaterThan(antes)
	await expect(cartoes(page, 'Triagem')).toHaveCount(2)
	await expect(dialogoDeEnvio(page)).toBeVisible()

	// como o Voltar do navegador, com o diálogo aberto
	await segurar(page, ROTA_DA_ESTEIRA, corpo)
	await page.evaluate(() => history.pushState(null, '', '/dwhub/leads'))
	await expect(page.getByText('Filtro ativo')).toHaveCount(0)
	await expect(dialogoDeEnvio(page)).toBeVisible()
	await expect(page.getByText('Este lead mudou')).toHaveCount(0)
})

test('na esteira, o lead que já foi enviado fecha o diálogo com o motivo, num só pedido', async ({
	page,
}) => {
	const { esteira } = await comEnvio(page)
	let pedidos = 0
	await page.route(`${API}/leads/TRIAGEM-0/envios`, route => {
		pedidos++
		return json(route, { error: 'ENVIO_EM_ANDAMENTO' }, 409)
	})
	await page.goto('/dwhub/leads?etapa=triagem')
	await botaoDeEnviar(page).click()
	await dialogoDeEnvio(page).getByText('Marcos Andrade · marcos@dwaprova.com.br').click()
	const antes = esteira.length
	await dialogoDeEnvio(page).getByRole('button', { name: 'Enviar lead' }).dblclick()

	await expect(
		page.getByText('Este lead já foi enviado a um corretor, que ainda tem tempo para aceitar.'),
	).toBeVisible()
	await expect(dialogoDeEnvio(page)).toHaveCount(0)
	expect(pedidos).toBe(1)
	expect(esteira.length).toBeGreaterThan(antes)
})

test('o aviso da recusa sai no "Novo lead", no "mais N" e ao trocar a etapa, o filtro ou o mês', async ({
	page,
}) => {
	await comEnvio(page)
	await page.route(`${API}/leads/TRIAGEM-0/envios`, route =>
		json(route, { error: 'ENVIO_EM_ANDAMENTO' }, 409),
	)
	const recusa = page.getByText('Este lead já foi enviado a um corretor, que ainda tem tempo para aceitar.')
	const serRecusado = async () => {
		await botaoDeEnviar(page).click()
		await dialogoDeEnvio(page).getByText('Marcos Andrade · marcos@dwaprova.com.br').click()
		await dialogoDeEnvio(page).getByRole('button', { name: 'Enviar lead' }).click()
		await expect(dialogoDeEnvio(page)).toHaveCount(0)
		await expect(recusa).toBeVisible()
	}
	await page.goto('/dwhub/leads?canal=SITE')

	await serRecusado()
	await page.getByRole('button', { name: 'Novo lead' }).click()
	const novoLead = page.getByRole('dialog', { name: 'Novo lead' })
	await expect(novoLead).toBeVisible()
	await expect(recusa).toHaveCount(0)
	await novoLead.getByRole('button', { name: 'Cancelar' }).click()
	await expect(novoLead).toHaveCount(0)

	await serRecusado()
	await page.getByRole('button', { name: 'mais 37 em Triagem' }).click()
	await expect(recusa).toHaveCount(0)
	await expect(cartoes(page, 'Triagem')).toHaveCount(23)
	await expect(page.locator('[data-recarregando]')).toHaveCount(0)

	await serRecusado()
	await page.getByRole('button', { name: 'Visita 5' }).click()
	await expect(recusa).toHaveCount(0)
	await page.getByRole('button', { name: 'Triagem 40' }).click()

	await serRecusado()
	await page.getByRole('button', { name: 'Limpar', exact: true }).click()
	await expect(recusa).toHaveCount(0)
	await expect(page.locator('[data-recarregando]')).toHaveCount(0)

	await serRecusado()
	await page.setViewportSize({ width: 1440, height: 900 })
	await expect(recusa).toBeVisible()
	await page.getByRole('button', { name: /Escolher o mês/ }).click()
	await page.getByRole('option').nth(1).click()
	await expect(recusa).toHaveCount(0)
})

test('a releitura, mesmo falhada, mantém o diálogo do envio, a busca e o corretor escolhido', async ({
	page,
}) => {
	const { fila, pedidos } = await comEnvio(page)
	await page.clock.install()
	await page.goto('/dwhub/leads?etapa=triagem')
	await botaoDeEnviar(page).click()
	const busca = dialogoDeEnvio(page).getByLabel('Buscar corretor')
	const marcos = dialogoDeEnvio(page).getByRole('radio', { name: /Marcos Andrade/ })
	await busca.fill('marcos')
	await dialogoDeEnvio(page).getByText('Marcos Andrade · marcos@dwaprova.com.br').click()
	const continua = async () => {
		await expect(busca).toHaveValue('marcos')
		await expect(marcos).toBeChecked()
	}

	fila.pessoas = 41
	await page.clock.fastForward(31_000)
	await expect(page.locator('.dwhub-esteira-etapas').getByText('Triagem 41')).toBeVisible()
	await continua()

	// a segunda só sai depois de a tela receber a primeira
	await page.route(ROTA_DA_ESTEIRA, route => route.fulfill({ status: 500, body: '' }), { times: 2 })
	for (let i = 0; i < 2; i++) {
		const falhada = page.waitForResponse(r => ROTA_DA_ESTEIRA.test(r.url()) && r.status() === 500)
		await page.clock.fastForward(31_000)
		await falhada
		await continua()
	}

	await dialogoDeEnvio(page).getByRole('button', { name: 'Enviar lead' }).click()
	await expect(dialogoDeEnvio(page)).toHaveCount(0)
	expect(pedidos).toEqual([{ corretorId: MARCOS, responsavelEsperadoId: null }])
})

test('com o quadro do filtro anterior à vista, "Enviar ao corretor" espera o novo', async ({ page }) => {
	const { corpo } = await comEnvio(page)
	await page.goto('/dwhub/leads?canal=SITE')
	await expect(botaoDeEnviar(page)).toBeVisible()
	const soltar = await segurar(page, ROTA_DA_ESTEIRA, corpo)
	await page.getByRole('button', { name: 'Limpar', exact: true }).click()
	await expect(page.getByText('Filtro ativo')).toHaveCount(0)
	await botaoDeEnviar(page).click()
	await expect(dialogoDeEnvio(page)).toHaveCount(0)

	soltar()
	await expect(page.locator('[data-recarregando]')).toHaveCount(0)
	await botaoDeEnviar(page).click()
	await expect(dialogoDeEnvio(page)).toBeVisible()
})

test('"Enviar ao corretor" não aparece com a API de antes', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads?etapa=triagem')
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	await expect(page.getByText('Enviar ao corretor')).toHaveCount(0)
})

test('a 1440 px, o lead que está com a distribuição não tem o botão em Corretor', async ({ page }) => {
	const { fila } = await comEnvio(page)
	fila.comADistribuicao = [comADistribuicao('CORRETOR-0')]
	await page.goto('/dwhub/leads?etapa=corretor')
	await expect(cartoes(page, 'Corretor').getByRole('button')).toBeVisible()
	await page.setViewportSize({ width: 1440, height: 900 })
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	await expect(page.getByRole('button', { name: /^Enviar ao corretor/ })).toHaveCount(0)
})

test('a 900 px vale a tela do celular; a 901 px, a do computador', async ({ page }) => {
	await comEnvio(page)
	await page.setViewportSize({ width: 900, height: 844 })
	await page.goto('/dwhub/leads?etapa=triagem')
	const etapas = page.getByRole('navigation', { name: 'Etapa à vista' })
	const naVista = page.locator('.dwhub-esteira-coluna:visible')
	await expect(etapas).toBeVisible()
	await expect(naVista).toHaveCount(1)
	await expect(botaoDeEnviar(page)).toBeVisible()
	await expect(abas(page)).toBeHidden()

	await page.setViewportSize({ width: 901, height: 844 })
	await expect(etapas).toHaveCount(0)
	await expect(naVista).toHaveCount(6)
	await expect(botaoDeEnviar(page)).toHaveCount(0)
	await expect(abas(page)).toBeVisible()
})
