import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B09 · Histórico dos documentos (task 14). `packages/api` não roda aqui: a leitura da B09 e a do
 * histórico (`GET /clientes/:id/documentos/historico`) são mockadas.
 */

const CLIENTE = '11111111-1111-4111-8111-111111111111'
const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const B09 = {
	cliente: { id: CLIENTE, nome: 'Ana Paula Santos' },
	levas: [
		{
			leva: 'PRIMEIRA',
			itens: [
				{
					tipo: 'RG_CPF',
					documento: {
						id: 'doc-rg',
						negociacaoId: null,
						situacao: 'APROVADO',
						nomeArquivo: 'rg.pdf',
						origem: 'APP',
						revisadoPor: null,
						revisadoPorNome: 'Rodrigo Caldas',
						revisadoEm: '2026-08-14T13:05:00.000Z',
						motivoDevolucao: null,
						enviadoEm: '2026-08-12T12:40:00.000Z',
					},
					acesso: { alcanca: true, porque: 'NEGOCIACAO_ABERTA' },
					acessoTerminaEm: null,
				},
				{ tipo: 'EXTRATO_BANCARIO', documento: null, acesso: null, acessoTerminaEm: null },
			],
			aprovados: 1,
			exigidos: 2,
		},
	],
	outros: [],
	limiteDeArquivoMb: 10,
	negociacaoAtivaId: '22222222-2222-4222-8222-222222222222',
	correspondenteNaNegociacao: true,
	telefone: '83999994821',
	renda: null,
}

const evento = (dados: Record<string, unknown>) => ({
	documentoId: 'doc-rg',
	vaga: 'doc-rg',
	tipo: 'RG_CPF',
	tentativa: 1,
	autor: null,
	autorTipo: 'USUARIO',
	doLeitor: false,
	motivo: null,
	finalidade: null,
	...dados,
})

const HISTORICO = {
	foraDoAlcance: 0,
	eventos: [
		evento({ id: 'e1', evento: 'ENVIADO_NO_APP', em: '2026-08-12T12:40:00.000Z', autorTipo: 'CLIENTE' }),
		evento({
			id: 'e2',
			evento: 'CORRECAO_SOLICITADA',
			em: '2026-08-13T12:00:00.000Z',
			autor: { nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' },
			motivo: 'Foto do RG ilegível',
		}),
		evento({
			id: 'e3',
			evento: 'ANEXADO',
			em: '2026-08-14T12:00:00.000Z',
			documentoId: 'doc-rg-2',
			tentativa: 2,
			autor: { nome: 'Marcos Silva', papel: 'CORRETOR' },
			doLeitor: true,
		}),
		evento({
			id: 'e4',
			evento: 'APROVADO',
			em: '2026-08-14T13:05:00.000Z',
			documentoId: 'doc-rg-2',
			tentativa: 2,
			autor: { nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' },
		}),
	],
}

async function entrarComoCorretor(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route('**/equipe/me', route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

/**
 * A B09 e o histórico falsos; `falhar` faz a leitura do histórico responder 500. Conta as leituras.
 * `depois`, se vier, é o histórico das leituras seguintes à primeira: o que aconteceu entre elas.
 */
async function mockar(page: Page, opcoes: { falhar?: boolean; depois?: typeof HISTORICO } = {}) {
	const leituras = { historico: 0 }
	await page.route(new RegExp(`^${API}/clientes/${CLIENTE}/documentos$`), route => json(route, B09))
	await page.route(new RegExp(`^${API}/clientes/${CLIENTE}/documentos/historico$`), route => {
		leituras.historico += 1
		if (opcoes.falhar) return json(route, { error: 'ERRO' }, 500)
		return json(route, leituras.historico > 1 && opcoes.depois ? opcoes.depois : HISTORICO)
	})
	return leituras
}

const painel = (page: Page, nome: string) => page.getByRole('region', { name: nome })

test.describe('B09 · Histórico dos documentos', () => {
	test('"Ver histórico" troca a lista pela linha do tempo, e "Ver documentos" volta', async ({ page }) => {
		await entrarComoCorretor(page)
		const leituras = await mockar(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await expect(painel(page, 'Documentos do processo')).toBeVisible()
		// fechado, o histórico não é lido
		expect(leituras.historico).toBe(0)
		await page.getByRole('button', { name: 'Ver histórico' }).click()

		const historico = painel(page, 'Histórico dos documentos')
		await expect(historico).toBeVisible()
		await expect(page).not.toHaveURL(/em-construcao/)
		const rg = historico.getByRole('region', {
			name: 'Documento de identidade (RG, CPF ou carteira de motorista)',
		})
		await expect(rg.locator('.dwhub-historico-item')).toHaveText([
			/Enviado pelo cliente no app.*12\/08 · 09:40/,
			/Correção solicitada por Rodrigo Caldas.*Foto do RG ilegível/,
			/Reanexado por você.*14\/08 · 09:00/,
			/Aprovado por Rodrigo Caldas.*14\/08 · 10:05/,
		])

		await page.getByRole('button', { name: 'Ver documentos' }).click()
		await expect(painel(page, 'Documentos do processo')).toBeVisible()
		await expect(page.locator('.dwhub-linha-documento', { hasText: 'Extrato bancário' })).toBeVisible()
	})

	test('reaberto dentro da validade do cache, o histórico relê e mostra o acesso que acabou de acontecer', async ({
		page,
	}) => {
		await entrarComoCorretor(page)
		// entre a primeira leitura e a segunda, o corretor abriu o RG (`GET /documentos/:id/arquivo`)
		const aberto = evento({
			id: 'e5',
			evento: 'ABERTO',
			em: '2026-08-15T12:00:00.000Z',
			documentoId: 'doc-rg-2',
			autor: { nome: 'Marcos Silva', papel: 'CORRETOR' },
			doLeitor: true,
		})
		const leituras = await mockar(page, { depois: { ...HISTORICO, eventos: [...HISTORICO.eventos, aberto] } })
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await page.getByRole('button', { name: 'Ver histórico' }).click()
		const rg = painel(page, 'Histórico dos documentos').getByRole('region', {
			name: 'Documento de identidade (RG, CPF ou carteira de motorista)',
		})
		await expect(rg.locator('.dwhub-historico-item')).toHaveCount(4)
		// a primeira abertura lê uma vez só
		expect(leituras.historico).toBe(1)
		await page.getByRole('button', { name: 'Ver documentos' }).click()
		await page.getByRole('button', { name: 'Ver histórico' }).click()

		await expect(rg.locator('.dwhub-historico-item').last()).toHaveText(/Aberto por você.*15\/08 · 09:00/)
		expect(leituras.historico).toBe(2)
	})

	test('com os documentos fora do alcance, o histórico não diz que não há documento', async ({ page }) => {
		await entrarComoCorretor(page)
		await page.route(new RegExp(`^${API}/clientes/${CLIENTE}/documentos$`), route => json(route, B09))
		// negociação encerrada com o prazo vencido: nenhum evento chega, e a resposta conta os de fora
		await page.route(new RegExp(`^${API}/clientes/${CLIENTE}/documentos/historico$`), route =>
			json(route, { eventos: [], foraDoAlcance: 2 }),
		)
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await page.getByRole('button', { name: 'Ver histórico' }).click()

		const historico = painel(page, 'Histórico dos documentos')
		await expect(historico).toContainText('são de negociação encerrada ou de outro corretor')
		await expect(historico).not.toContainText('Nenhum documento anexado ou revisado ainda.')
	})

	test('a leitura do histórico que falha avisa no painel, e a lista continua a um clique', async ({
		page,
	}) => {
		await entrarComoCorretor(page)
		await mockar(page, { falhar: true })
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await page.getByRole('button', { name: 'Ver histórico' }).click()

		await expect(painel(page, 'Histórico dos documentos').getByRole('alert')).toHaveText(
			'Não foi possível carregar o histórico. Tente de novo.',
		)
		await page.getByRole('button', { name: 'Ver documentos' }).click()
		await expect(painel(page, 'Documentos do processo')).toBeVisible()
	})
})
