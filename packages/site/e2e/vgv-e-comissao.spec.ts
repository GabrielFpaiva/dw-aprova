import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 70 · VGV e comissão (decisão 11 da supertask de 29/09). O Gerente define o percentual da
 * comissão na G05, e a A06 mostra a venda congelada no contrato: o VGV, a data e a comissão.
 *
 * `packages/api` não roda aqui: a API falsa guarda o que o `PUT /regras-operacionais` recebeu e o
 * devolve, como `EditarRegrasOperacionais` faria. A conta da comissão e o congelamento estão nos testes
 * da API.
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '00000000-0000-4000-8000-00000000070a'
const CLIENTE = '00000000-0000-4000-8000-00000000070c'
const GERENTE = { id: 'gerente-e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }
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
	/** A API de antes da task 70: sem `venda` na A06 e sem `comissaoPercentual` na G05. */
	apiAntiga: boolean
	venda: {
		vgv: string
		contratoAssinadoEm: string
		comissaoPercentual: string | null
		comissao: string | null
	} | null
	comissaoPercentual: string | null
	atualizadaEm: string | null
	puts: Record<string, unknown>[]
}

function leituraDaA06(e: Estado) {
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: CLIENTE,
			cliente: 'Ana Paula Santos',
			unidade: 'Reserva do Vale · T2 · 704',
			corretor: 'Marcos Silva',
			valor: e.venda?.vgv ?? '342000.00',
			atualizadoEm: '2026-09-28T12:00:00.000Z',
			situacao: 'CONTRATO_ASSINADO',
			iniciadaEm: '2026-08-18T12:00:00.000Z',
		},
		etapa: 'CONTRATO_ASSINADO',
		jornada: [],
		unidade: {
			empreendimentoId: 'e1',
			empreendimento: 'Reserva do Vale',
			bloco: 'T2',
			numero: '704',
			andar: 7,
			quartos: 2,
			metragem: '58.00',
			desdeEm: '2026-08-18T12:00:00.000Z',
		},
		financiamento: null,
		pendencia: null,
		documentacaoQueFalta: [],
		anotacoes: [],
		acoes: [],
		...(e.apiAntiga ? {} : { venda: e.venda }),
	}
}

function leituraDaG05(e: Estado) {
	return {
		prazos: {
			leadSemContatoDias: 2,
			processoParadoDias: 10,
			clienteSemContatoDias: 7,
			acessoAposFimDias: 30,
		},
		limiteDeArquivoMb: 10,
		tetoDeArquivoMb: 50,
		fixos: { prazoExigenciaDias: 5 },
		distribuicao: {
			correspondenteAutomatico: true,
			corretorTrocaCorrespondente: false,
			leadSemCodigoNaFila: true,
			corretorLiberaLead: true,
		},
		atualizadaEm: e.atualizadaEm,
		atualizadaPor: e.atualizadaEm ? GERENTE.nome : null,
		...(e.apiAntiga ? {} : { comissaoPercentual: e.comissaoPercentual }),
	}
}

async function entrar(page: Page, inicial: Partial<Estado> = {}) {
	const estado: Estado = {
		apiAntiga: false,
		venda: null,
		comissaoPercentual: null,
		atualizadaEm: null,
		puts: [],
		...inicial,
	}
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') return responder(route, 200, GERENTE)
		if (caminho === `/hub/admin/negociacoes/${NEGOCIACAO}`) return responder(route, 200, leituraDaA06(estado))
		if (caminho === '/regras-operacionais' && req.method() === 'GET')
			return responder(route, 200, leituraDaG05(estado))
		if (caminho === '/regras-operacionais' && req.method() === 'PUT') {
			const corpo = req.postDataJSON() as Record<string, unknown>
			// A trava otimista do `EditarRegrasOperacionais`: a versão lida tem de ser a gravada.
			if ((corpo.atualizadaEm ?? null) !== estado.atualizadaEm)
				return responder(route, 409, { error: 'REGRAS_ALTERADAS_POR_OUTRO' })
			estado.puts.push(corpo)
			if (!estado.apiAntiga && 'comissaoPercentual' in corpo)
				estado.comissaoPercentual = corpo.comissaoPercentual as string | null
			estado.atualizadaEm = '2026-09-30T12:00:00.000Z'
			return responder(route, 200, leituraDaG05(estado))
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: COMPILACAO })
	return estado
}

const campoDaComissao = (page: Page) => page.getByLabel('Comissão sobre o VGV')

test.describe('VGV e comissão (task 70)', () => {
	test('A06: o contrato mostra o VGV, a data e a comissão congelados', async ({ page }) => {
		await entrar(page, {
			venda: {
				vgv: '335000.00',
				contratoAssinadoEm: '2026-09-22T15:00:00.000Z',
				comissaoPercentual: '5.50',
				comissao: '18425.00',
			},
		})
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

		const painel = page
			.locator('section.dwhub-painel')
			.filter({ hasText: 'Gravada na assinatura do contrato' })
		await expect(page.getByText('Gravada na assinatura do contrato')).toBeVisible({ timeout: COMPILACAO })
		await expect(painel).toContainText('R$ 335.000')
		await expect(painel).toContainText('22/09/2026')
		await expect(painel).toContainText('R$ 18.425 · 5,5% do VGV')
		// o cabeçalho diz o valor da venda, e não o preço de hoje
		await expect(page.getByText(/R\$ 335\.000\s+·\s+iniciada em/)).toBeVisible()
	})

	test('A06: contrato sem percentual diz que saiu sem comissão; a API de antes não mostra o painel', async ({
		page,
	}) => {
		const estado = await entrar(page, {
			venda: {
				vgv: '342000.00',
				contratoAssinadoEm: '2026-09-22T15:00:00.000Z',
				comissaoPercentual: null,
				comissao: null,
			},
		})
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
		await expect(page.getByText('Sem percentual definido na assinatura')).toBeVisible({ timeout: COMPILACAO })

		estado.apiAntiga = true
		await page.reload()
		await expect(page.getByText('Unidade bloqueada')).toBeVisible({ timeout: COMPILACAO })
		await expect(page.getByText('Gravada na assinatura do contrato')).toHaveCount(0)
	})

	test('G05: o Gerente define o percentual com vírgula, e a API recebe o decimal', async ({ page }) => {
		const estado = await entrar(page)
		await page.goto('/dwhub/regras')
		await expect(campoDaComissao(page)).toHaveValue('', { timeout: COMPILACAO })

		await campoDaComissao(page).fill('120')
		await expect(page.getByText('Use de 0,01 a 100%, com até duas casas.')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Salvar regras' })).toBeDisabled()

		await campoDaComissao(page).fill('5,5')
		await page.getByRole('button', { name: 'Salvar regras' }).click()
		await expect(page.getByText('Regras salvas.')).toBeVisible()
		expect(estado.puts.at(-1)).toMatchObject({ comissaoPercentual: '5.50', processoParadoDias: 10 })
		await expect(campoDaComissao(page)).toHaveValue('5,5')

		// o ponto é casa decimal, como a vírgula: "2.5" é 2,5%, e não 25% (review da #188)
		await campoDaComissao(page).fill('2.5')
		await expect(campoDaComissao(page)).toHaveValue('2,5')
		await page.getByRole('button', { name: 'Salvar regras' }).click()
		await expect(page.getByText('Regras salvas.')).toBeVisible()
		expect(estado.puts.at(-1)).toMatchObject({ comissaoPercentual: '2.50' })

		// apagar o campo tira o percentual: os contratos seguintes saem sem comissão
		await campoDaComissao(page).fill('')
		await page.getByRole('button', { name: 'Salvar regras' }).click()
		await expect(page.getByText('Regras salvas.')).toBeVisible()
		expect(estado.puts.at(-1)).toMatchObject({ comissaoPercentual: null })
	})

	/** Review da #188 (Codex): o 409 de quem mudou só um prazo não pode devolver a comissão velha. */
	test('G05: depois do 409, a comissão que outro Gerente gravou fica, e o Salvar de novo não a desfaz', async ({
		page,
	}) => {
		const estado = await entrar(page, { comissaoPercentual: '5.00' })
		await page.goto('/dwhub/regras')
		await expect(campoDaComissao(page)).toHaveValue('5', { timeout: COMPILACAO })

		// outro Gerente grava 7% enquanto esta tela está aberta
		estado.comissaoPercentual = '7.00'
		estado.atualizadaEm = '2026-09-30T11:00:00.000Z'

		await page.getByLabel('Processo parado em análise').fill('12')
		await page.getByRole('button', { name: 'Salvar regras' }).click()
		await expect(page.getByText('alterou as regras')).toBeVisible()
		await expect(campoDaComissao(page)).toHaveValue('7')

		await page.getByRole('button', { name: 'Salvar regras' }).click()
		await expect(page.getByText('Regras salvas.')).toBeVisible()
		expect(estado.puts.at(-1)).toMatchObject({ processoParadoDias: 12, comissaoPercentual: '7.00' })
	})

	test('G05 com a API de antes: sem o painel, e o Salvar não manda o campo', async ({ page }) => {
		const estado = await entrar(page, { apiAntiga: true })
		await page.goto('/dwhub/regras')
		await expect(page.getByLabel('Processo parado em análise')).toHaveValue('10', { timeout: COMPILACAO })
		await expect(campoDaComissao(page)).toHaveCount(0)

		await page.getByLabel('Processo parado em análise').fill('12')
		await page.getByRole('button', { name: 'Salvar regras' }).click()
		await expect(page.getByText('Regras salvas.')).toBeVisible()
		expect(estado.puts.at(-1)).not.toHaveProperty('comissaoPercentual')
	})
})
