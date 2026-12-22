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

test('a 1440 px, as abas ficam no mesmo lugar nas duas telas', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads')
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)
	const naEsteira = await abas(page).boundingBox()

	await abas(page).getByRole('link', { name: 'Lista' }).click()
	await expect(page.getByRole('region', { name: 'Leads para recuperar' })).toBeVisible()
	expect(naEsteira).not.toBeNull()
	expect(await abas(page).boundingBox()).toEqual(naEsteira)
})

test('a 390 px, as colunas rolam de lado, a página não, e os filtros se alinham às abas', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await entrar(page, 'GERENTE')
	await page.goto('/dwhub/leads')
	await expect(cartoes(page, 'Triagem')).toHaveCount(3)

	const esteira = page.getByRole('region', { name: 'Etapas dos leads' })
	expect(await esteira.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
	).toBe(0)
	await cartoes(page, 'Contrato').first().scrollIntoViewIfNeeded()
	expect(await esteira.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)

	const x = async (seletor: string) => (await page.locator(seletor).first().boundingBox())?.x
	const dasAbas = await x('.dwhub-abas-de-leads')
	expect(await x('.dwhub-esteira-resumo')).toBe(dasAbas)
	expect(await x('.dwhub-cabecalho .dwhub-barra-de-filtros-linha > *')).toBe(dasAbas)
})
