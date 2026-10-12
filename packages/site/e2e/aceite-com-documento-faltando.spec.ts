import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 45 · o aceite com documento faltando (opção A, decidida pelo Gabriel em 12/10).
 *
 * Com o processo em simulação e um documento da primeira leva devolvido, a B08 mostra o "Cliente aceitou a
 * simulação" desligado, com o que falta à vista e no `title`, e o "Anexar documentos" ao lado. Anexado o
 * documento, a leitura seguinte não diz mais que falta, e o aceite volta.
 *
 * `packages/api` não roda aqui: a leitura é mockada em `page.route`, e um pega-tudo responde 500 ao que o
 * teste não previu. A recusa do lado da API (`DOCUMENTACAO_INCOMPLETA`, 409) está nos testes dela
 * (`RegistrarAceiteDaSimulacao.test.ts`, `Financiamento.http.test.ts`).
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '00000000-0000-4000-8000-000000000a45'
const PROCESSO = '00000000-0000-4000-8000-000000000b45'
const CLIENTE = '00000000-0000-4000-8000-000000000c45'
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

interface Estado {
	etapa: string
	documentacaoQueFalta: string[]
	aceites: number
}

/** `GET /hub/corretor/negociacoes/:id`: o processo em simulação, com a simulação registrada. */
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
			parcelaEstimada: '1847.00',
			entrada: '42000.00',
			atualizadoEm: '2026-09-29T12:00:00.000Z',
			simulacao: {
				id: 's1',
				registradaEm: '2026-09-30T12:00:00.000Z',
				dataSimulacao: '2026-09-29',
				temPdf: true,
			},
			inconformidade: null,
		},
		pendencia: null,
		documentacaoQueFalta: estado.documentacaoQueFalta,
		contagem: { documentos: 5, visitas: 1 },
		acoes: [],
	}
}

async function montarApi(page: Page, inicial: Pick<Estado, 'documentacaoQueFalta'>) {
	const estado: Estado = { etapa: 'SIMULACAO', aceites: 0, ...inicial }
	// o pega-tudo vem primeiro: no Playwright, a rota registrada por último tem precedência
	await page.route(new RegExp(`^${API}/`), route => json(route, { error: 'NAO_MOCKADO' }, 500))
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(new RegExp(`^${API}/(equipe|hub|processos-caixa)/`), async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') return json(route, CORRETOR)
		if (caminho === `/hub/corretor/negociacoes/${NEGOCIACAO}`) return json(route, leituraDaB08(estado))
		if (caminho === `/processos-caixa/${PROCESSO}/aceite` && req.method() === 'POST') {
			estado.aceites++
			estado.etapa = 'AGUARDANDO_ASSINATURA'
			return json(route, { etapa: 'AGUARDANDO_ASSINATURA' })
		}
		return json(route, { error: 'NAO_MOCKADO' }, 500)
	})
	return estado
}

async function entrarNaB08(page: Page) {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: COMPILACAO })
	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
	await expect(page.getByText('Rodrigo Caldas').first()).toBeVisible({ timeout: COMPILACAO })
}

const DICA = /^Falta anexar: .+\. O aceite espera a documentação completa\.$/

test.describe('Task 45 · o aceite espera a primeira leva', () => {
	test('com um documento devolvido, o aceite fica desligado com a dica; anexado e relido, ele volta', async ({
		page,
	}) => {
		const api = await montarApi(page, { documentacaoQueFalta: ['COMPROVANTE_RESIDENCIA'] })
		await entrarNaB08(page)

		const aceite = page.getByRole('button', { name: 'Cliente aceitou a simulação' })
		await expect(aceite).toBeDisabled()
		await expect(aceite).toHaveAttribute('title', DICA)
		await expect(page.getByText(DICA)).toBeVisible()
		await expect(page.getByRole('button', { name: 'Anexar documentos' })).toBeVisible()

		// o documento foi anexado de novo: a leitura seguinte não diz mais que falta
		api.documentacaoQueFalta = []
		await page.reload()
		await expect(aceite).toBeEnabled({ timeout: COMPILACAO })
		await expect(page.getByText(DICA)).toHaveCount(0)

		await aceite.click()
		await expect(page.getByText('Aceite da simulação registrado.')).toBeVisible()
		expect(api.aceites).toBe(1)
	})
})
