import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 87 · "Refazer simulação" (reunião de 08/10). Depois do aceite do cliente, a C02 não oferece mais o
 * "Cadastrar nova simulação". Se o banco mudar as condições (decisão 1 de 29/09), o correspondente volta o
 * processo à simulação pelo "Refazer simulação", escondido no painel da aba Simulações, com um motivo.
 *
 * `packages/api` não roda aqui: a API falsa guarda o motivo que o `POST /processos-caixa/:id/simulacao/refazer`
 * recebeu e devolve a C02 em simulação na leitura seguinte, como `RefazerSimulacao` e a leitura fariam. As
 * regras do lado da API (papel, etapa, motivo, auditoria) estão nos testes dela.
 */

const API = 'http://localhost:3101'
const PROCESSO = '00000000-0000-4000-8000-00000000c087'
const NEGOCIACAO = '00000000-0000-4000-8000-00000000087a'
const CORRESPONDENTE = { id: 'corresp-e2e', nome: 'Bruno Sales', papel: 'CORRESPONDENTE' }
/** A primeira visita a uma rota a compila no `next dev`: a troca de tela espera mais. */
const COMPILACAO = 30_000

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

interface Estado {
	refeito: boolean
	posts: unknown[]
	/** A API de antes da task: ainda oferece o "Cadastrar nova simulação" depois do aceite. */
	apiAntiga: boolean
}

const ORDEM = [
	'DOCUMENTOS_RECEBIDOS',
	'ANALISE_CREDITO',
	'SIMULACAO',
	'AGUARDANDO_ASSINATURA',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'CONFORME',
]

/** O que `GET /hub/correspondente/processos/:id` devolve: aguardando assinatura, ou de volta à simulação. */
function leituraDaC02(e: Estado) {
	const etapa = e.refeito ? 'SIMULACAO' : 'AGUARDANDO_ASSINATURA'
	const atual = ORDEM.indexOf(etapa)
	return {
		processo: {
			id: PROCESSO,
			cliente: 'Ana Paula Santos',
			protocolo: null,
			etapa,
			naEtapaDesdeEm: '2026-10-07T15:00:00.000Z',
			unidade: 'Reserva do Vale · T2 · 704',
			corretor: 'Marcos Silva',
		},
		contagem: { documentos: 7, simulacoes: 1, retornos: 0 },
		etapas: ORDEM.map((nome, i) => ({
			etapa: nome,
			estado: i < atual ? 'feito' : i === atual ? 'atual' : 'futuro',
			em: i <= atual ? '2026-10-01T15:00:00.000Z' : null,
		})),
		complemento: {
			documentos: { quantidade: 7, ultimoAnexadoPor: 'Marcos Silva' },
			simulacao: { parcelaEstimada: '849.31' },
			envio: { protocolo: null, enviadoEm: null },
			analise: { desdeEm: null, ultimoRetornoEm: null },
			credito: null,
			assinatura: {
				aceiteEm: e.refeito ? null : '2026-10-06T15:00:00.000Z',
				formularioEm: null,
				formularioPor: null,
				entrevistaEm: null,
				assinadoEm: null,
				pedeEntrevista: false,
			},
		},
		acoes: e.refeito
			? ['CADASTRAR_SIMULACAO']
			: e.apiAntiga
				? ['CADASTRAR_SIMULACAO', 'LIBERAR_FORMULARIO']
				: ['LIBERAR_FORMULARIO', 'REFAZER_SIMULACAO'],
		limiteDeArquivoMb: 10,
		simulacoes: [
			{
				id: '00000000-0000-4000-8000-0000000005a1',
				registradaEm: '2026-10-05T12:00:00.000Z',
				registradaPor: 'Bruno Sales',
				valorUnidade: '342000.00',
				valorFinanciado: '145000.00',
				entrada: '40000.00',
				subsidio: '0.00',
				parcelaEstimada: '849.31',
				prazoMeses: 360,
				vigente: true,
			},
		],
		retornos: [],
		documentos: [],
		negociacaoId: NEGOCIACAO,
		podeAnotar: true,
		anotacoes: [],
	}
}

async function entrar(page: Page, inicial: Partial<Estado> = {}) {
	const estado: Estado = { refeito: false, posts: [], apiAntiga: false, ...inicial }
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') return responder(route, 200, CORRESPONDENTE)
		if (caminho === `/hub/correspondente/processos/${PROCESSO}`)
			return responder(route, 200, leituraDaC02(estado))
		if (caminho === `/processos-caixa/${PROCESSO}/simulacao/refazer` && req.method() === 'POST') {
			estado.posts.push(req.postDataJSON())
			estado.refeito = true
			return responder(route, 200, { etapa: 'SIMULACAO' })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: COMPILACAO })
	await page.goto(`/dwhub/financiamentos/${PROCESSO}`)
	return estado
}

const agora = (page: Page) => page.getByRole('region', { name: 'O que fazer agora' })
const dialogo = (page: Page) => page.getByRole('dialog', { name: 'Refazer simulação' })

test.describe('Refazer simulação depois do aceite (task 87)', () => {
	test('C02: o "Cadastrar nova simulação" some; o Refazer, na aba Simulações, volta o processo com o motivo', async ({
		page,
	}) => {
		const api = await entrar(page)
		await expect(agora(page).getByRole('button', { name: 'Liberar formulário' })).toBeVisible({
			timeout: COMPILACAO,
		})
		await expect(page.getByRole('button', { name: 'Cadastrar nova simulação' })).toHaveCount(0)
		await expect(page.getByRole('button', { name: 'Refazer simulação' })).toHaveCount(0)

		await page.getByRole('tab', { name: /^Simulações/ }).click()
		await page
			.getByRole('region', { name: 'Simulações' })
			.getByRole('button', { name: 'Refazer simulação' })
			.click()

		const confirmar = dialogo(page).getByRole('button', { name: 'Refazer simulação' })
		await expect(confirmar).toBeDisabled()
		await dialogo(page)
			.getByLabel(/^Motivo/)
			.fill('  O banco mudou a taxa depois do aceite.  ')
		await confirmar.click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toEqual([{ motivo: 'O banco mudou a taxa depois do aceite.' }])
		await expect(page.getByText('O processo voltou para a simulação.')).toBeVisible()
		await expect(agora(page).getByRole('button', { name: 'Cadastrar nova simulação' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Refazer simulação' })).toHaveCount(0)
	})

	test('C02: cancelar o diálogo não chama a API', async ({ page }) => {
		const api = await entrar(page)
		await page.getByRole('tab', { name: /^Simulações/ }).click({ timeout: COMPILACAO })
		await page.getByRole('button', { name: 'Refazer simulação' }).click()
		await dialogo(page)
			.getByLabel(/^Motivo/)
			.fill('Engano')
		await dialogo(page).getByRole('button', { name: 'Cancelar' }).click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toEqual([])
		await expect(agora(page).getByRole('button', { name: 'Liberar formulário' })).toBeVisible()
	})

	test('C02 com a API de antes da task: o "Cadastrar nova simulação" continua, e o Refazer não aparece', async ({
		page,
	}) => {
		await entrar(page, { apiAntiga: true })
		await expect(agora(page).getByRole('button', { name: 'Cadastrar nova simulação' })).toBeVisible({
			timeout: COMPILACAO,
		})
		await page.getByRole('tab', { name: /^Simulações/ }).click()
		await expect(page.getByRole('button', { name: 'Refazer simulação' })).toHaveCount(0)
	})
})
