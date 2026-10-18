import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B05 e B09 a 390 px (task 101, PR A): a classe `.dwhub-linha-interesse-copy` é das duas telas, e a linha
 * da B05 com três ações (Agendar visita, Cliente escolheu o imóvel, Encerrar) é a mais larga. Nenhuma
 * das duas pode rolar na horizontal no celular, e nenhum botão pode ficar cortado pela borda.
 */

const API = 'http://localhost:3101'
const LARGURA = 390
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
}
const HORA = 3_600_000

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

test.use({ viewport: { width: LARGURA, height: 844 } })

async function entrarComoCorretor(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const larguraDaPagina = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth)

/** Os botões que passam da borda direita da tela (cortados ou fora dela). */
async function botoesPraForaDaTela(page: Page) {
	return page.evaluate(largura => {
		return [...document.querySelectorAll('button')]
			.filter(b => b.getClientRects().length > 0)
			.map(b => ({
				texto: (b.textContent ?? '').trim(),
				direita: Math.round(b.getBoundingClientRect().right),
			}))
			.filter(b => b.direita > largura)
	}, LARGURA)
}

test('B05 a 390 px: a linha com três ações (CONTATO_REALIZADO, sem visita) não rola na horizontal', async ({
	page,
}) => {
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === '/hub/corretor/interesses' && req.method() === 'GET')
			return responder(route, 200, {
				novos: 0,
				empreendimentos: [{ id: '00000000-0000-4000-8000-0000000000e1', nome: 'Reserva do Vale' }],
				interesses: [
					{
						id: '00000000-0000-4000-8000-0000000000a1',
						clienteId: '00000000-0000-4000-8000-0000000000c1',
						cliente: 'Ana Paula Santos de Albuquerque Montenegro',
						unidade: 'Reserva do Vale · T2 · 411',
						unidadeId: '00000000-0000-4000-8000-0000000000d1',
						metragem: null,
						valor: null,
						desdeEm: new Date(Date.now() - 24 * HORA).toISOString(),
						estado: 'CONTATO_REALIZADO',
						visita: null,
					},
				],
			})
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	await entrarComoCorretor(page)
	await page.goto('/dwhub/interesses')
	const linha = page.locator('.dwhub-linha-interesse')
	await expect(linha.getByRole('button', { name: 'Cliente escolheu o imóvel' })).toBeVisible()
	await expect(linha.getByRole('button', { name: 'Encerrar', exact: true })).toBeVisible()

	expect(await larguraDaPagina(page), 'scrollWidth da página').toBeLessThanOrEqual(LARGURA)
	expect.soft(await botoesPraForaDaTela(page), 'botões além da borda direita').toEqual([])
})

const CLIENTE = '11111111-1111-4111-8111-111111111111'

test('B09 a 390 px: Documentos do cliente não rola na horizontal', async ({ page }) => {
	const item = (tipo: string, documento: unknown = null) => ({
		tipo,
		documento,
		acesso: documento ? { alcanca: true, porque: 'NEGOCIACAO_ABERTA' } : null,
		acessoTerminaEm: null,
	})
	await page.route('**/equipe/me', route =>
		responder(route, 200, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(new RegExp(`^${API}/clientes/${CLIENTE}/documentos$`), route =>
		responder(route, 200, {
			cliente: { id: CLIENTE, nome: 'Ana Paula Santos de Albuquerque Montenegro' },
			levas: [
				{
					leva: 'PRIMEIRA',
					itens: [
						item('RG_CPF', {
							id: 'doc-rg',
							negociacaoId: null,
							situacao: 'APROVADO',
							nomeArquivo: 'RG_CPF.pdf',
							origem: 'APP',
							revisadoPor: '9923c25f-4b1e-4c2a-8d3f-6a7b8c9d0e1f',
							revisadoPorNome: 'Rodrigo Caldas',
							revisadoEm: '2026-08-14T12:00:00.000Z',
							motivoDevolucao: null,
							enviadoEm: '2026-08-10T12:00:00.000Z',
						}),
						item('COMPROVANTE_RESIDENCIA'),
						item('EXTRATO_BANCARIO'),
					],
					aprovados: 1,
					exigidos: 3,
				},
			],
			outros: [],
			limiteDeArquivoMb: 1,
			negociacaoAtivaId: '22222222-2222-4222-8222-222222222222',
			correspondenteNaNegociacao: true,
			avisoDoAnexo: 'CORRESPONDENTE',
			telefone: '83999994821',
			renda: null,
		}),
	)
	await entrarComoCorretor(page)
	await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)
	await expect(page.getByText('Extrato bancário')).toBeVisible()

	expect(await larguraDaPagina(page), 'scrollWidth da página').toBeLessThanOrEqual(LARGURA)
	expect.soft(await botoesPraForaDaTela(page), 'botões além da borda direita').toEqual([])
})
