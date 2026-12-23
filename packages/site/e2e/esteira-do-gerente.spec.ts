import { expect, type Page, type Route, test } from '@playwright/test'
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

test('a 390 px, uma etapa por vez, sem reler a API ao trocar nem passar da largura', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	const { esteira } = await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads')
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
	const contrato = etapas.getByRole('button', { name: 'Contrato 5' })
	await contrato.click()
	await expect(contrato).toHaveAttribute('aria-current', 'true')
	await expect(naVista).toHaveCount(1)
	await expect(naVista).toHaveAttribute('aria-label', 'Contrato')
	await expect(cartoes(page, 'Contrato')).toHaveCount(3)
	expect(consulta(page)).toEqual({ etapa: 'contrato' })
	expect(esteira).toHaveLength(lidas)
	expect(await sobra()).toBe(0)

	// a etapa da URL abre à vista, com a barra rolada até ela e a página parada
	await page.reload()
	await expect(cartoes(page, 'Contrato')).toHaveCount(3)
	await expect(contrato).toBeInViewport({ ratio: 1 })
	expect(await sobra()).toBe(0)
	expect(await page.evaluate(() => window.scrollY)).toBe(0)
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
	await page.route(ROTA_DA_ESTEIRA, route => {
		const url = new URL(route.request().url())
		return url.searchParams.has('canal') ? route.fulfill({ status: 500, body: '' }) : json(route, quadro(url))
	})
	await page.goto('/dwhub/leads?canal=SITE')
	await expect(page.locator('.dwhub-estado-erro')).toBeVisible()
	await page.getByRole('button', { name: 'Limpar', exact: true }).click()

	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	await expect(page.getByRole('heading', { level: 1, name: 'Leads' })).toBeFocused()
})
