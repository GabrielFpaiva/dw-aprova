import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 106.5 · A pré-análise na C01 do correspondente (spec `2026-10-22-task-106-5-pre-analise-design.md`,
 * C-E17 e C-E18). `packages/api` não roda aqui: a API é falsa. O painel "Pré-análises" só aparece com a
 * chave `preAnalises` na visão geral; cada documento é link para a C03, e decidir lá relê a visão geral
 * antes de voltar, para o primeiro quadro da C01 já vir sem o documento decidido como "aguardando".
 */

const API = 'http://localhost:3101'
const CLIENTE = '33333333-3333-4333-8333-333333333333'
const DOC_RESIDENCIA = '44444444-4444-4444-8444-444444444441'
const DOC_RENDA = '44444444-4444-4444-8444-444444444442'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const horasAtras = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString()

type Documento = { id: string; tipo: string; situacao: 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO' }
type PreAnalise = {
	clienteId: string
	cliente: string
	abertaEm: string
	aguardando: number
	documentos: Documento[]
}

const preAnalise = (documentos: Documento[]): PreAnalise => ({
	clienteId: CLIENTE,
	cliente: 'Ana Paula Moreira',
	abertaEm: horasAtras(30),
	aguardando: documentos.filter(d => d.situacao === 'AGUARDANDO_REVISAO').length,
	documentos,
})

const RESIDENCIA: Documento = {
	id: DOC_RESIDENCIA,
	tipo: 'COMPROVANTE_RESIDENCIA',
	situacao: 'AGUARDANDO_REVISAO',
}
const RENDA: Documento = { id: DOC_RENDA, tipo: 'COMPROVANTE_RENDA', situacao: 'AGUARDANDO_REVISAO' }

/** A visão geral da C01, com ou sem a chave `preAnalises` (a API de antes não a manda). */
function visaoGeral(preAnalises?: PreAnalise[]) {
	return {
		empreendimentos: [],
		indicadores: {
			esperamVoce: { analisar: 0, simular: 0, enviar: 0 },
			emAnalise: { total: 0, maisAntigoDesdeEm: null },
			pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
		},
		total: 0,
		processos: [],
		...(preAnalises ? { preAnalises } : {}),
	}
}

async function entrar(page: Page, aoLerAVisaoGeral: (route: Route) => Promise<void> | void) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' }),
	)
	await page.route(new RegExp(`^${API}/hub/correspondente/visao-geral`), aoLerAVisaoGeral)
	await page.route(new RegExp(`^${API}/hub/correspondente/triagens`), route => json(route, { leads: [] }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('rodrigo@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const painel = (page: Page) => page.getByRole('heading', { name: 'Pré-análises' })
const linkDe = (page: Page, tipo: RegExp) => page.getByRole('link', { name: tipo })

test('com pré-análise aberta, a C01 mostra o painel com cliente, há quanto tempo, aguardando e um link por documento', async ({
	page,
}) => {
	await entrar(page, route => json(route, visaoGeral([preAnalise([RESIDENCIA, RENDA])])))

	await expect(painel(page)).toBeVisible()
	await expect(page.getByText('Ana Paula Moreira')).toBeVisible()
	// "há quanto tempo": a abertura foi há 30 h
	await expect(page.getByText(/1 dia|30 horas/)).toBeVisible()
	// quantos documentos aguardam
	await expect(page.getByText(/2 documentos aguardando|2 aguardando/)).toBeVisible()
	await expect(linkDe(page, /Comprovante de residência/)).toHaveAttribute(
		'href',
		`/dwhub/documentos/${DOC_RESIDENCIA}`,
	)
	await expect(linkDe(page, /Comprovante de renda/)).toHaveAttribute('href', `/dwhub/documentos/${DOC_RENDA}`)
})

test('sem nenhuma pré-análise aberta, o painel diz "Nenhuma pré-análise com você."', async ({ page }) => {
	await entrar(page, route => json(route, visaoGeral([])))

	await expect(painel(page)).toBeVisible()
	await expect(page.getByText('Nenhuma pré-análise com você.')).toBeVisible()
})

test('com a API de antes (sem a chave preAnalises), o painel não aparece', async ({ page }) => {
	await entrar(page, route => json(route, visaoGeral()))

	// a C01 já carregou (a saudação do correspondente), só o painel das pré-análises não
	await expect(
		page
			.getByText(/Rodrigo/)
			.filter({ visible: true })
			.first(),
	).toBeVisible()
	await expect(painel(page)).toHaveCount(0)
	await expect(page.getByText('Nenhuma pré-análise com você.')).toHaveCount(0)
})

test('o documento da pré-análise abre a C03; aprovar volta à C01 já relida, sem ele como aguardando no primeiro quadro', async ({
	page,
}) => {
	let aprovado = false
	let leiturasDepoisDeAprovar = 0
	await entrar(page, async route => {
		if (!aprovado) return json(route, visaoGeral([preAnalise([RESIDENCIA, RENDA])]))
		leiturasDepoisDeAprovar++
		// a releitura demora: se a C03 não relê antes de voltar, a C01 abre com o cache velho nesse intervalo
		await new Promise(resolve => setTimeout(resolve, 1500))
		return json(route, visaoGeral([preAnalise([{ ...RESIDENCIA, situacao: 'APROVADO' }, RENDA])]))
	})
	await page.route(new RegExp(`^${API}/hub/correspondente/documentos/${DOC_RESIDENCIA}$`), route =>
		json(route, {
			id: DOC_RESIDENCIA,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'AGUARDANDO_REVISAO',
			cliente: 'Ana Paula Moreira',
			anexadoPor: null,
			origem: 'APP',
			enviadoEm: horasAtras(30),
			tamanhoBytes: 2048,
			nomeArquivo: 'residencia.pdf',
			tentativa: 1,
			anteriorDevolvidaEm: null,
			processoId: null,
		}),
	)
	await page.route(new RegExp(`^${API}/documentos/${DOC_RESIDENCIA}/arquivo$`), route =>
		route.fulfill({ status: 500, body: '' }),
	)
	const aprovacoes: string[] = []
	await page.route(`${API}/documentos/${DOC_RESIDENCIA}/aprovar`, route => {
		aprovacoes.push(route.request().method())
		aprovado = true
		return json(route, { id: DOC_RESIDENCIA, situacao: 'APROVADO' })
	})

	await linkDe(page, /Comprovante de residência/).click()
	await expect(page).toHaveURL(new RegExp(`/dwhub/documentos/${DOC_RESIDENCIA}$`))
	await page.getByRole('button', { name: 'Aprovar documento' }).first().click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 10_000 })

	expect(aprovacoes).toEqual(['POST'])
	// o primeiro quadro da C01: o documento aprovado não é mais link de "aguardando"; o outro continua
	await expect(painel(page)).toBeVisible()
	expect(await linkDe(page, /Comprovante de residência/).count()).toBe(0)
	expect(await linkDe(page, /Comprovante de renda/).count()).toBe(1)
	// e a releitura aconteceu antes de voltar (ao menos uma leitura depois da aprovação)
	expect(leiturasDepoisDeAprovar).toBeGreaterThan(0)
})

test('a 390 px o painel não rola para o lado, nem com nome e documentos longos', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	const documentos: Documento[] = [
		RESIDENCIA,
		RENDA,
		{ id: '44444444-4444-4444-8444-444444444443', tipo: 'EXTRATO_BANCARIO', situacao: 'AGUARDANDO_REVISAO' },
		{ id: '44444444-4444-4444-8444-444444444444', tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO' },
	]
	await entrar(page, route =>
		json(
			route,
			visaoGeral([
				{ ...preAnalise(documentos), cliente: 'Ana Paula Moreira de Albuquerque Cavalcanti Siqueira' },
			]),
		),
	)

	await expect(painel(page)).toBeVisible()
	await expect(linkDe(page, /Comprovante de residência/)).toBeVisible()
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
