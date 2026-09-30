import { join } from 'node:path'
import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 66 · o corretor simula na carteira dele (decisão 8 da reunião de 29/09).
 *
 * Da B08, "Cadastrar simulação" abre a C04 do processo com o menu do corretor; o PDF sobe, a leitura
 * preenche os dados, e o "Salvar" volta à B08, relida, com a simulação nova. O botão só aparece
 * quando a leitura da API oferece (`acoes`): a API de antes da task 66, sem o campo, não o mostra.
 *
 * `packages/api` não roda aqui: toda leitura é mockada em `page.route`, e um pega-tudo responde 500 ao
 * que o teste não previu. Que o corretor de outra carteira recebe 404 e o Gerente 403 é da API
 * (`Financiamento.http.test.ts`, `SimulacaoDoCorretor.test.ts`).
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '00000000-0000-4000-8000-0000000000a6'
const PROCESSO = '00000000-0000-4000-8000-0000000000b6'
const CLIENTE = '00000000-0000-4000-8000-0000000000c6'
const CORRETOR = { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}
/** A primeira visita a uma rota a compila no `next dev`: a troca de tela espera mais. */
const COMPILACAO = 30_000

const json = (route: Route, corpo: unknown, status = 200) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

/** O que o leitor do PDF acha: todos os campos, valores inventados. */
const CAMPOS_LIDOS = {
	valorAvaliacao: '345000.00',
	valorUnidade: '342000.00',
	valorFinanciado: '260200.00',
	entrada: '42000.00',
	subsidio: '18500.00',
	cotaMaximaPct: '80.00',
	comprometimentoRendaPct: '28.86',
	prazoMeses: 360,
	prazoMaximoMeses: 420,
	carenciaMeses: 0,
	sistemaAmortizacao: 'PRICE / TR',
	seguradora: 'CAIXA SEGURADORA',
	tipoPagamento: 'Débito em conta',
	parcelaEstimada: '1847.00',
	jurosNominais: 'TR + 4.5000% a.a.',
	jurosEfetivos: 'TR + 4.5941% a.a.',
	descontoJurosPct: '0.50',
	tipoPessoa: 'Física',
	tipoFinanciamento: 'Aquisição de imóvel novo',
	cidade: 'JOAO PESSOA - PB',
	itemProduto: 'NPMCMV - Imóvel Novo Individual',
	rendaConsiderada: '6400.00',
	prazoConstrucaoMeses: 24,
	dataSimulacao: '2026-09-29',
	perguntas: {
		fgtsTresAnos: true,
		subsidioAnterior: false,
		relacionamentoCaixa: true,
		servidorPublico: false,
		creditoSalarioOuPrevidencia: false,
		maisDeUmComprador: false,
		loteAlienado: false,
	},
}

/** `GET /hub/corretor/negociacoes/:id`, com o processo e, se houver, a simulação registrada. */
function leituraDaB08(estado: Estado) {
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: CLIENTE,
			cliente: 'Ana Paula Santos',
			unidade: 'Reserva do Vale · T2 · 704',
			valor: '342000.00',
			situacao: 'FINANCIAMENTO',
			iniciadaEm: '2026-08-18T12:00:00.000Z',
		},
		etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		telefone: '83999994821',
		jornada: [],
		unidade: { empreendimento: 'Reserva do Vale', bloco: 'T2', numero: '704' },
		financiamento: {
			processoId: PROCESSO,
			correspondente: 'Rodrigo Caldas',
			etapa: estado.etapa,
			parcelaEstimada: estado.salvas ? '1847.00' : null,
			entrada: estado.salvas ? '42000.00' : null,
			atualizadoEm: '2026-09-29T12:00:00.000Z',
			simulacao: estado.salvas
				? { id: 's1', registradaEm: '2026-09-30T12:00:00.000Z', dataSimulacao: '2026-09-29', temPdf: true }
				: null,
			inconformidade: null,
		},
		pendencia: null,
		documentacaoQueFalta: [],
		contagem: { documentos: 6, visitas: 1 },
		...(estado.acoes ? { acoes: estado.acoes } : {}),
	}
}

/** O que `GET /hub/admin/clientes/:id` devolve ao corretor da carteira (B16), com a negociação embutida. */
function leituraDaB16() {
	return {
		cliente: {
			id: CLIENTE,
			nome: 'Ana Paula Santos',
			cpf: '123.456.789-09',
			telefone: '(83) 99999-4821',
			telefoneParaContato: '83999994821',
			desdeEm: '2026-08-12T12:00:00.000Z',
			etapa: 'FINANCIAMENTO',
		},
		contagem: { interesses: 1, documentos: 6, visitas: 1, historico: 12 },
		jornada: [],
		responsaveis: [
			{ papel: 'CORRETOR', nome: 'Marcos Silva' },
			{ papel: 'CORRESPONDENTE', nome: 'Rodrigo Caldas' },
		],
		unidade: {
			empreendimentoId: 'e1',
			empreendimento: 'Reserva do Vale',
			bloco: 'T2',
			numero: '704',
			andar: 7,
			quartos: 2,
			metragem: '58.00',
			valor: '342000.00',
			estado: 'RESERVADA',
		},
		negociacaoId: NEGOCIACAO,
	}
}

/** `GET /hub/corretor/processos/:id/simulacao`: o recorte da C02 que a C04 usa, e a negociação. */
function leituraDaC04() {
	return {
		processo: {
			id: PROCESSO,
			negociacaoId: NEGOCIACAO,
			cliente: 'Ana Paula Santos',
			protocolo: null,
			unidade: 'Reserva do Vale · T2 · 704',
		},
		acoes: ['CADASTRAR_SIMULACAO'],
		limiteDeArquivoMb: 10,
		simulacoes: [],
	}
}

interface Estado {
	etapa: string
	/** Ausente: a API de antes da task 66. */
	acoes?: string[]
	salvas: number
	corpos: unknown[]
	leiturasDaB08: number
	leiturasDaB16: number
}

async function montarApi(page: Page, inicial: Pick<Estado, 'etapa' | 'acoes'>) {
	const estado: Estado = { ...inicial, salvas: 0, corpos: [], leiturasDaB08: 0, leiturasDaB16: 0 }
	// o pega-tudo vem primeiro: no Playwright, a rota registrada por último tem precedência
	await page.route(new RegExp(`^${API}/`), route => json(route, { error: 'NAO_MOCKADO' }, 500))
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(new RegExp(`^${API}/(equipe|hub|processos-caixa|storage)/`), async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') return json(route, CORRETOR)
		if (caminho === `/hub/corretor/negociacoes/${NEGOCIACAO}`) {
			estado.leiturasDaB08++
			return json(route, leituraDaB08(estado))
		}
		if (caminho === `/hub/corretor/processos/${PROCESSO}/simulacao`) return json(route, leituraDaC04())
		if (caminho === `/hub/admin/clientes/${CLIENTE}`) {
			estado.leiturasDaB16++
			return json(route, leituraDaB16())
		}
		if (caminho === `/processos-caixa/${PROCESSO}/simulacoes/pdf` && req.method() === 'POST')
			return json(
				route,
				{
					chave: `simulacao/${PROCESSO}/arquivo.pdf`,
					url: `${API}/storage/envio`,
					expiraEm: '2026-09-30T13:00:00.000Z',
				},
				201,
			)
		if (caminho === '/storage/envio' && req.method() === 'PUT')
			return route.fulfill({ status: 200, headers: CORS, body: '' })
		if (caminho === `/processos-caixa/${PROCESSO}/simulacoes/pdf/leitura`)
			return json(route, { campos: CAMPOS_LIDOS, naoEncontrados: [], total: 31 })
		if (caminho === `/processos-caixa/${PROCESSO}/simulacoes` && req.method() === 'POST') {
			estado.corpos.push(req.postDataJSON())
			estado.salvas++
			estado.etapa = 'SIMULACAO'
			return json(route, { id: 's1' }, 201)
		}
		return json(route, { error: 'NAO_MOCKADO' }, 500)
	})
	return estado
}

async function entrar(page: Page) {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: COMPILACAO })
}

async function entrarNaB08(page: Page) {
	await entrar(page)
	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
	await expect(page.getByText('Rodrigo Caldas').first()).toBeVisible({ timeout: COMPILACAO })
}

test.describe('Task 66 · simulação pelo corretor', () => {
	test('da B08 à C04 com o menu do corretor, e de volta à B08 relida com a simulação nova', async ({
		page,
	}) => {
		const api = await montarApi(page, { etapa: 'DOCUMENTOS_RECEBIDOS', acoes: ['CADASTRAR_SIMULACAO'] })
		await entrarNaB08(page)

		await page.getByRole('button', { name: 'Cadastrar simulação' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/financiamentos/${PROCESSO}/simulacao$`), {
			timeout: COMPILACAO,
		})
		await expect(page.getByRole('heading', { name: 'Cadastrar simulação' })).toBeVisible({
			timeout: COMPILACAO,
		})
		// o menu dele: Clientes em destaque, Leads e Imóveis, sem Financiamentos
		const menu = page.locator('.dwhub-navbar-menu')
		await expect(menu.locator('[aria-current="page"]')).toHaveText('Clientes')
		await expect(menu.getByRole('link', { name: 'Leads' })).toBeVisible()
		await expect(menu.getByRole('link', { name: 'Financiamentos' })).toHaveCount(0)

		await page.locator('input[type="file"]').setInputFiles(join(__dirname, 'fixtures', 'simulacao.pdf'))
		await expect(page.getByRole('tab', { name: 'Dados da simulação' })).toHaveAttribute(
			'aria-selected',
			'true',
		)
		const antes = api.leiturasDaB08
		await page.locator('.dwhub-acoes-do-formulario').getByRole('button', { name: 'Salvar simulação' }).click()

		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${NEGOCIACAO}$`), { timeout: COMPILACAO })
		expect(api.salvas).toBe(1)
		expect(api.corpos[0]).toMatchObject({
			pdf: `simulacao/${PROCESSO}/arquivo.pdf`,
			parcelaEstimada: '1847.00',
		})
		// a B08 foi lida de novo depois do "Salvar", e mostra a parcela da simulação nova
		expect(api.leiturasDaB08).toBeGreaterThan(antes)
		await expect(page.getByText('R$ 1.847').first()).toBeVisible()
		await expect(page.getByText('Simulação salva no processo.')).toBeVisible()
	})

	test('Cancelar na C04 volta à B08, sem gravar', async ({ page }) => {
		const api = await montarApi(page, { etapa: 'SIMULACAO', acoes: ['CADASTRAR_SIMULACAO'] })
		await entrarNaB08(page)
		await page.getByRole('button', { name: 'Cadastrar simulação' }).click()
		await expect(page.getByRole('heading', { name: 'Cadastrar simulação' })).toBeVisible({
			timeout: COMPILACAO,
		})
		await page.getByRole('button', { name: 'Cancelar' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${NEGOCIACAO}$`), { timeout: COMPILACAO })
		expect(api.salvas).toBe(0)
	})

	test('sem a ação na leitura, a B08 não oferece: depois do aceite, e na API de antes da task 66', async ({
		page,
	}) => {
		const api = await montarApi(page, { etapa: 'AGUARDANDO_ASSINATURA', acoes: [] })
		await entrarNaB08(page)
		await expect(page.getByRole('button', { name: 'Cadastrar simulação' })).toHaveCount(0)

		// a API de antes: processo em simulação, e nenhum `acoes` na resposta
		api.etapa = 'SIMULACAO'
		api.acoes = undefined
		await page.reload()
		await expect(page.getByRole('button', { name: 'Cliente aceitou a simulação' })).toBeVisible({
			timeout: COMPILACAO,
		})
		await expect(page.getByRole('button', { name: 'Cadastrar simulação' })).toHaveCount(0)
	})

	/** Review da task 66: aberta da aba Financiamento da B16, a C04 volta ao cliente, e não à B08. */
	test('da aba Financiamento do cliente (B16), salvar volta ao cliente, relido', async ({ page }) => {
		const api = await montarApi(page, { etapa: 'DOCUMENTOS_RECEBIDOS', acoes: ['CADASTRAR_SIMULACAO'] })
		await entrar(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)
		await page.getByRole('tab', { name: /Financiamento/ }).click({ timeout: COMPILACAO })

		await page.getByRole('button', { name: 'Cadastrar simulação' }).click()
		await expect(page).toHaveURL(
			new RegExp(`/dwhub/financiamentos/${PROCESSO}/simulacao\\?volta=%2Fdwhub%2Fclientes%2F${CLIENTE}$`),
			{ timeout: COMPILACAO },
		)
		await page.locator('input[type="file"]').setInputFiles(join(__dirname, 'fixtures', 'simulacao.pdf'))
		await expect(page.getByRole('tab', { name: 'Dados da simulação' })).toHaveAttribute(
			'aria-selected',
			'true',
		)
		const antes = api.leiturasDaB16
		await page.locator('.dwhub-acoes-do-formulario').getByRole('button', { name: 'Salvar simulação' }).click()

		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`), { timeout: COMPILACAO })
		expect(api.salvas).toBe(1)
		expect(api.leiturasDaB16).toBeGreaterThan(antes)
	})

	test('uma volta que não é tela do corretor é ignorada: Cancelar leva à B08', async ({ page }) => {
		await montarApi(page, { etapa: 'SIMULACAO', acoes: ['CADASTRAR_SIMULACAO'] })
		await entrar(page)
		await page.goto(
			`/dwhub/financiamentos/${PROCESSO}/simulacao?volta=${encodeURIComponent('https://evil.example/dwhub')}`,
		)
		await expect(page.getByRole('heading', { name: 'Cadastrar simulação' })).toBeVisible({
			timeout: COMPILACAO,
		})
		await page.getByRole('button', { name: 'Cancelar' }).click()
		await expect(page).toHaveURL(new RegExp(`^http://localhost:\\d+/dwhub/negociacoes/${NEGOCIACAO}$`), {
			timeout: COMPILACAO,
		})
	})
})
