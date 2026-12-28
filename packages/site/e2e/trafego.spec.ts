import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 130.6 · A aba Tráfego da Gerente em `/dwhub/leads/trafego` e a coluna dela na esteira, ligadas à API.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const AGORA = new Date('2026-12-28T12:00:00-03:00')
const FGTS = { id: '900001', nome: '[IA] Use seu FGTS na entrada - 16/12/2026' }
const TOUR = { id: '900002', nome: '[IA] Tour em Mangabeira - 16/12/2026' }
const NUMEROS = {
	investido: 112_000,
	contatos: 108,
	leads: 66,
	visitas: 21,
	contratos: 0,
	custoPorLead: 1697,
	custoPorVisita: 5333,
	custoPorContrato: null,
}

const json = (route: Route, corpo: unknown) =>
	route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) })

function trafego(url: URL) {
	const campanha = url.searchParams.get('campanha')
	const mes = url.searchParams.get('mes') ?? '2026-12'
	return {
		agora: AGORA.toISOString(),
		mes,
		lidaEm: AGORA.toISOString(),
		noAr: 2,
		total: NUMEROS,
		campanhas: [FGTS, TOUR]
			.filter(c => !campanha || c.id === campanha)
			// a miniatura da Meta venceu
			.map(c => ({ ...c, noAr: true, imagem: `${API}/miniatura-vencida.jpg`, ...NUMEROS })),
		porDia: Array.from({ length: 28 }, (_, i) => ({
			dia: `${mes}-${String(i + 1).padStart(2, '0')}`,
			duda: i % 4,
			pagina: i % 7,
		})),
		opcoes: [FGTS, TOUR],
	}
}

const VAZIA = { agora: 0, noMes: 0, parados: 0, cartoes: [] }
function esteira(url: URL) {
	const semFiltro = !url.searchParams.has('canal')
	const { investido, leads, custoPorLead } = NUMEROS
	return {
		agora: AGORA.toISOString(),
		mes: '2026-12',
		contratosNoMes: 5,
		meta: 12,
		parados: 0,
		corretores: [],
		trafego: semFiltro
			? {
					investido,
					leads,
					custoPorLead,
					campanhas: [{ ...FGTS, imagem: null, investido, leads, custoPorLead }],
				}
			: null,
		colunas: {
			DUDA: VAZIA,
			TRIAGEM: VAZIA,
			CORRETOR: VAZIA,
			VISITA: VAZIA,
			CREDITO: VAZIA,
			CONTRATO: { ...VAZIA, agora: 5 },
		},
	}
}

/** Entra e guarda a consulta de cada leitura da aba. */
async function entrar(page: Page, papel: 'GERENTE' | 'CORRETOR') {
	const lidas: string[] = []
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Bia Costa', papel, podeAtuarComoCorretor: false, noModoCorretor: false }),
	)
	await page.route(/\/hub\/(dono|corretor)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/miniatura-vencida\.jpg$/, route => route.fulfill({ status: 403, body: '' }))
	await page.route(/\/hub\/gerente\/trafego(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		lidas.push(url.search)
		return json(route, trafego(url))
	})
	await page.route(/\/hub\/gerente\/esteira(\?.*)?$/, route =>
		json(route, esteira(new URL(route.request().url()))),
	)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('bia@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
	return lidas
}

const abas = (page: Page) => page.getByRole('navigation', { name: 'Telas de leads' })
const campanhas = (page: Page) => page.getByRole('region', { name: 'Campanhas' }).locator('tbody tr')
const consulta = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams)
const sobra = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const [largura, altura] of [
	[1440, 900],
	[390, 844],
] as const) {
	test(`a ${largura} px, a aba abre, filtra pela URL e não passa da largura`, async ({ page }) => {
		await page.setViewportSize({ width: largura, height: altura })
		const lidas = await entrar(page, 'GERENTE')
		await page.goto('/dwhub/leads/trafego')
		await expect(campanhas(page)).toHaveCount(2)
		await expect(abas(page).getByRole('link', { name: 'Tráfego' })).toHaveAttribute('aria-current', 'page')
		// a miniatura que falhou virou o ícone
		await expect(campanhas(page).locator('svg')).toHaveCount(2)
		await expect(page.locator('.dwhub-imagem-da-campanha img')).toHaveCount(0)
		expect(await sobra(page)).toBe(0)

		await page.getByRole('button', { name: /Filtrar por campanha/ }).click()
		await page.getByRole('option', { name: 'Use seu FGTS na entrada' }).click()
		await expect(campanhas(page)).toHaveCount(1)
		expect(consulta(page)).toEqual({ campanha: FGTS.id })

		await page.getByRole('button', { name: /Escolher o mês/ }).click()
		await page.getByRole('option').nth(1).click()
		await expect.poll(() => lidas.at(-1)).toBe(`?mes=2026-11&campanha=${FGTS.id}`)
		await expect(page.getByRole('button', { name: /novembro de 2026/ })).toBeVisible()

		await page.reload()
		await expect(campanhas(page)).toHaveCount(1)
		expect(await sobra(page)).toBe(0)
	})
}

test('com a API de antes, sem a rota, a tela oferece "Tentar de novo" e volta sozinha', async ({ page }) => {
	await entrar(page, 'GERENTE')
	let publicada = false
	await page.route(/\/hub\/gerente\/trafego(\?.*)?$/, route =>
		publicada
			? json(route, trafego(new URL(route.request().url())))
			: route.fulfill({ status: 404, body: '404 Not Found' }),
	)
	await page.clock.install()
	await page.goto('/dwhub/leads/trafego')
	await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
	await expect(abas(page)).toBeVisible()

	publicada = true
	await page.clock.fastForward(31_000)
	await expect(campanhas(page)).toHaveCount(2)
})

test('o corretor não entra na aba nem lê a API dela', async ({ page }) => {
	const lidas = await entrar(page, 'CORRETOR')
	await page.goto('/dwhub/leads/trafego')
	await expect(page).toHaveURL(/\/dwhub\/sem-permissao/)
	expect(lidas).toHaveLength(0)
})

test('na esteira, a coluna vem primeiro e some com o filtro de origem', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads')
	const coluna = page.getByRole('region', { name: 'Tráfego', exact: true })
	await expect(coluna.getByRole('listitem')).toHaveText([/Use seu FGTS na entrada.*R\$ 16,97 por lead/])
	await expect(page.locator('.dwhub-esteira-coluna').first()).toHaveAttribute('aria-label', 'Tráfego')
	await expect(page.getByText('Investido em anúncios')).toBeVisible()

	await page.goto('/dwhub/leads?canal=SITE')
	await expect(page.locator('.dwhub-esteira-resumo')).toContainText('Contratos no mês')
	await expect(coluna).toHaveCount(0)
	await expect(page.getByText('Investido em anúncios')).toHaveCount(0)
})

test('a 390 px, a esteira abre na Triagem, e Tráfego é a primeira etapa', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads?etapa=triagem')
	const etapas = page.getByRole('navigation', { name: 'Etapa à vista' }).getByRole('button')
	await expect(etapas).toHaveCount(7)
	await expect(etapas.nth(2)).toHaveAttribute('aria-current', 'true')

	await etapas.first().click()
	await expect(page.getByText('R$ 16,97 por lead')).toBeVisible()
	expect(consulta(page)).toEqual({ etapa: 'trafego' })
	expect(await sobra(page)).toBe(0)
	await page.reload()
	await expect(page.getByText('R$ 16,97 por lead')).toBeVisible()
})
