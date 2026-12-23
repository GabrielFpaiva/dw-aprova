import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 75 · O Gerente vincula o lead da página de captura (nome e WhatsApp, sem CPF) ao cliente do CPF, ou ao
 * cliente com o mesmo WhatsApp que a A02 sugere; e o lead da captura é titular no "Registrar pedido" (A15.1).
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const CLIENTE = '33333333-3333-4333-8333-333333333333'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const LEAD = {
	id: 'l1',
	clienteId: null,
	cliente: 'Maria da Captura',
	cpf: null,
	corretor: null,
	corretorId: null,
	motivoDoBloqueio: null,
	esperandoDesdeEm: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
	estado: 'NOVO',
	vencendoOPrazo: false,
	origem: 'INSTAGRAM',
	envio: null,
	podeEnviar: true,
	podeVincular: true,
	mesmoWhatsApp: null as { clienteId: string; nome: string } | null,
	telefone: '83998765432',
	triagem: null,
	triagemDescricao: null,
	triagemDelegadaA: null,
}

const fila = (leads: object[]) => ({
	indicadores: {
		naFila: leads.length,
		novosNaSemana: leads.length,
		contatoPendente: 0,
		vencendoOPrazo: 0,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: 0,
	},
	prazoDeContatoDias: 2,
	contagem: {
		TODOS: leads.length,
		NOVO: leads.length,
		CONTATO_PENDENTE: 0,
		CONTATO_REALIZADO: 0,
		EM_AVALIACAO: 0,
		RECUPERADO: 0,
	},
	corretores: [],
	correspondentes: [],
	leads,
	paraEnviar: [],
	agora: new Date().toISOString(),
})

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }),
	)
	await page.route(/\/hub\/(dono|gerente)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const linhas = (page: Page) => page.locator('.dwhub-tabela-linha')

/** "Vincular" nunca é a ação cheia da linha (task 125-B3): mora no ⋯ da primeira linha. */
async function abrirOMenuDaPrimeiraLinha(page: Page) {
	await linhas(page).first().getByRole('button', { name: 'Mais ações para Maria da Captura' }).click()
}

test('o Gerente vincula pela sugestão do mesmo WhatsApp, e o lead sai da linha com cliente', async ({
	page,
}) => {
	await entrar(page)
	let vinculado = false
	const pedidos: unknown[] = []
	await page.route(/\/hub\/(dono|gerente)\/leads(\?.*)?$/, route =>
		json(
			route,
			fila([
				vinculado
					? { ...LEAD, clienteId: CLIENTE, cpf: '•••.982.•••-••', podeVincular: false }
					: { ...LEAD, mesmoWhatsApp: { clienteId: CLIENTE, nome: 'Maria Cliente' } },
			]),
		),
	)
	await page.route(`${API}/leads/l1/vinculo`, async route => {
		pedidos.push(route.request().postDataJSON())
		vinculado = true
		await json(route, { leadId: 'l1', clienteId: CLIENTE, clienteNovo: false, fundido: false })
	})

	await page.goto('/dwhub/leads/lista')
	await abrirOMenuDaPrimeiraLinha(page)
	await page.getByRole('menuitem', { name: 'Vincular' }).click()

	const dialogo = page.getByRole('dialog', { name: 'Vincular ao cliente' })
	await expect(dialogo).toBeVisible()
	await expect(dialogo).toContainText('WhatsApp (83) 9 9876-5432')
	await expect(
		dialogo.getByRole('radio', { name: /Maria Cliente, cliente com o mesmo WhatsApp/ }),
	).toBeChecked()
	await expect(dialogo.getByLabel('CPF', { exact: true })).toHaveCount(0)
	await dialogo.getByRole('button', { name: 'Vincular' }).click()

	await expect(dialogo).toHaveCount(0)
	expect(pedidos).toEqual([{ clienteId: CLIENTE }])
	await expect(page.getByRole('status').filter({ hasText: 'Lead vinculado ao cliente.' })).toBeVisible()
	// a ausência só prova algo com o ⋯ aberto: o "Delegar" visível mostra que o menu está aberto e sem "Vincular"
	await abrirOMenuDaPrimeiraLinha(page)
	await expect(page.getByRole('menuitem', { name: 'Delegar' })).toBeVisible()
	await expect(page.getByRole('menuitem', { name: 'Vincular' })).toHaveCount(0)
	await expect(linhas(page).first().getByRole('button', { name: 'Vincular' })).toHaveCount(0)
})

test('pelo CPF: o CPF inválido não sai da tela; o válido vai só com os dígitos', async ({ page }) => {
	await entrar(page)
	const pedidos: unknown[] = []
	await page.route(/\/hub\/(dono|gerente)\/leads(\?.*)?$/, route => json(route, fila([LEAD])))
	await page.route(`${API}/leads/l1/vinculo`, async route => {
		pedidos.push(route.request().postDataJSON())
		await json(route, { leadId: 'l1', clienteId: CLIENTE, clienteNovo: true, fundido: false })
	})

	await page.goto('/dwhub/leads/lista')
	await abrirOMenuDaPrimeiraLinha(page)
	await page.getByRole('menuitem', { name: 'Vincular' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Vincular ao cliente' })
	await expect(dialogo.getByRole('radio')).toHaveCount(0)

	await dialogo.getByLabel('CPF', { exact: true }).fill('52998224')
	await dialogo.getByRole('button', { name: 'Vincular' }).click()
	await expect(dialogo).toContainText('CPF incompleto. Confira os 11 dígitos.')
	expect(pedidos).toEqual([])

	await dialogo.getByLabel('CPF', { exact: true }).fill('52998224725')
	await expect(dialogo.getByLabel('CPF', { exact: true })).toHaveValue('529.982.247-25')
	await dialogo.getByRole('button', { name: 'Vincular' }).click()

	await expect(dialogo).toHaveCount(0)
	expect(pedidos).toEqual([{ cpf: '52998224725' }])
	await expect(page.getByRole('status').filter({ hasText: 'O cliente foi cadastrado' })).toBeVisible()
})

test('o cliente de outro corretor fica no diálogo; o lead que já foi vinculado fecha e relê', async ({
	page,
}) => {
	await entrar(page)
	let leituras = 0
	let resposta = 'CLIENTE_DE_OUTRO_CORRETOR'
	await page.route(/\/hub\/(dono|gerente)\/leads(\?.*)?$/, route => {
		leituras++
		return json(route, fila([LEAD]))
	})
	await page.route(`${API}/leads/l1/vinculo`, route => json(route, { error: resposta }, 409))

	await page.goto('/dwhub/leads/lista')
	await abrirOMenuDaPrimeiraLinha(page)
	await page.getByRole('menuitem', { name: 'Vincular' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Vincular ao cliente' })
	await dialogo.getByLabel('CPF', { exact: true }).fill('52998224725')
	await dialogo.getByRole('button', { name: 'Vincular' }).click()
	await expect(dialogo).toContainText('Envie o lead ao corretor do cliente antes de vincular.')

	resposta = 'LEAD_JA_VINCULADO'
	const antes = leituras
	await dialogo.getByRole('button', { name: 'Vincular' }).click()
	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText('Este lead já foi vinculado a um cliente.')).toBeVisible()
	expect(leituras).toBeGreaterThan(antes)
})

test('o lead da captura é titular no "Registrar pedido": aparece com o WhatsApp e vai com o leadId', async ({
	page,
}) => {
	await entrar(page)
	const buscas: string[] = []
	const pedidos: unknown[] = []
	await page.route(/\/hub\/admin\/pedidos-do-titular\/titulares\?.*$/, route => {
		buscas.push(route.request().url())
		return json(route, {
			titulares: [
				{
					clienteId: null,
					leadId: 'l1',
					nome: 'Maria da Captura',
					cpf: null,
					telefone: '83998765432',
					ehLead: true,
				},
			],
		})
	})
	await page.route(/\/hub\/admin\/pedidos-do-titular(\?.*)?$/, route =>
		json(route, {
			indicadores: {
				abertos: 0,
				aguardandoTitular: 0,
				vencemEmAte3Dias: 0,
				proximoVencimento: null,
				respondidosNoMes: 0,
				recusadosNoMes: 0,
			},
			abas: { TODOS: 0, ABERTOS: 0, AGUARDANDO_TITULAR: 0, RESPONDIDOS: 0, RECUSADOS: 0 },
			pedidos: [],
		}),
	)
	await page.route(`${API}/titular/pedidos`, async route => {
		pedidos.push(route.request().postDataJSON())
		await json(route, { pedidoId: 'p1', venceEm: new Date().toISOString() }, 201)
	})
	await page.route(/\/hub\/admin\/pedidos-do-titular\/p1$/, route => route.fulfill({ status: 500, body: '' }))

	await page.goto('/dwhub/pedidos-do-titular?registrar=1')
	const dialogo = page.getByRole('dialog', { name: 'Registrar pedido do titular' })
	await dialogo.getByLabel('Titular', { exact: true }).fill('maria')
	const sugestao = dialogo.getByRole('button', {
		name: 'Maria da Captura (lead da página de contato, sem CPF) · WhatsApp (83) 9 9876-5432',
	})
	await sugestao.click()
	await dialogo.getByLabel('O que o titular pediu').fill('Pediu pelo WhatsApp para apagarem o contato')
	await dialogo.getByRole('button', { name: 'Registrar pedido' }).click()

	await expect(page).toHaveURL(/\/dwhub\/pedidos-do-titular\/p1$/, { timeout: 20_000 })
	expect(buscas.some(url => url.includes('comLeads=true'))).toBe(true)
	expect(pedidos).toEqual([expect.objectContaining({ leadId: 'l1' })])
	expect(JSON.stringify(pedidos)).not.toContain('clienteId')
})
