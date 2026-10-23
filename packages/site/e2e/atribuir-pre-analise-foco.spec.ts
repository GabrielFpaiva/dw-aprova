import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B16.2 · O foco do diálogo de atribuir a pré-análise (task 106.5, E7b). O "Atribuir" que abre o diálogo mora no
 * painel "Pré-análise sem correspondente", que some quando a atribuição dá certo: o foco não pode ir ao body.
 * `ClienteConectada` passa `focoDeRetorno` com o seletor da aba selecionada; só um DOM real prova que ele acha o
 * elemento (os testes de unidade rodam sem DOM). Sem atribuir (o "Voltar"), o foco volta ao gatilho.
 */

const API = 'http://localhost:3101'
const CLIENTE = '00000000-0000-4000-8000-00000000000c'
const PRE_ANALISE = '00000000-0000-4000-8000-0000000000a1'
const CORRESPONDENTE = '00000000-0000-4000-8000-0000000000b1'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

type Correspondente = { id: string; nome: string; disponivel: boolean }
const RODRIGO: Correspondente = { id: CORRESPONDENTE, nome: 'Rodrigo Caldas', disponivel: true }
const PAULO: Correspondente = {
	id: '00000000-0000-4000-8000-0000000000b2',
	nome: 'Paulo Nunes',
	disponivel: false,
}

function leituraDaB16(atribuida: boolean, correspondentes: Correspondente[]) {
	return {
		cliente: {
			id: CLIENTE,
			nome: 'Ana Paula Santos',
			cpf: '123.456.789-09',
			telefone: '(83) 99999-4821',
			telefoneParaContato: '83999994821',
			desdeEm: '2026-08-12T12:00:00.000Z',
			etapa: 'INTERESSE_RECEBIDO',
		},
		contagem: { interesses: 1, documentos: 0, visitas: 0, historico: 4 },
		jornada: [],
		responsaveis: [{ papel: 'CORRETOR', nome: 'Marcos Silva' }],
		unidade: null,
		negociacaoId: null,
		negociacaoCancelada: null,
		negociacaoDeOutroCorretor: null,
		preAnaliseOrfa: atribuida ? null : { id: PRE_ANALISE, correspondentes },
	}
}

async function montar(
	page: Page,
	{
		correspondentes = [RODRIGO],
		releituraCai = false,
	}: { correspondentes?: Correspondente[]; releituraCai?: boolean } = {},
) {
	let atribuida = false
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' })
		if (caminho === `/hub/admin/clientes/${CLIENTE}`) {
			// depois do PUT, a releitura do detalhe cai: a tela segue com a lista de antes
			if (atribuida && releituraCai) return responder(route, 500, { error: 'ERRO_INTERNO' })
			return responder(route, 200, leituraDaB16(atribuida, correspondentes))
		}
		if (caminho === `/pre-analises/${PRE_ANALISE}/correspondente` && req.method() === 'PUT') {
			atribuida = true
			return responder(route, 200, { id: PRE_ANALISE })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto(`/dwhub/clientes/${CLIENTE}`)
}

const atribuir = (page: Page) => page.getByRole('button', { name: 'Atribuir', exact: true })

test('atribuída, o painel some e o foco vai para a aba selecionada', async ({ page }) => {
	await montar(page)
	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo).toBeVisible()
	await dialogo.getByRole('button', { name: 'Atribuir' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByRole('heading', { name: 'Pré-análise sem correspondente' })).toHaveCount(0)
	const abaSelecionada = page.locator('.dwhub-abas-lista [role="tab"][aria-selected="true"]')
	await expect(abaSelecionada).toHaveCount(1)
	await expect(abaSelecionada).toBeFocused()
})

test('fechando pelo "Voltar", o foco volta ao "Atribuir" que abriu o diálogo', async ({ page }) => {
	await montar(page)
	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo).toBeVisible()
	await dialogo.getByRole('button', { name: 'Voltar' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(atribuir(page)).toBeFocused()
})

test('gravada com a releitura caída: o aviso aparece e o "Atribuir" do painel fica desligado, com o texto de atualizar', async ({
	page,
}) => {
	await montar(page, { releituraCai: true })
	await atribuir(page).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Atribuir' }).click()

	await expect(page.getByText('Pré-análise atribuída a Rodrigo Caldas.')).toBeVisible()
	await expect(atribuir(page)).toBeDisabled()
	await expect(page.getByText('Atualize a página para ver a situação de agora.')).toBeVisible()
})

test('com o primeiro indisponível, o marcado de saída é o disponível; escolhendo o indisponível, o diálogo leva o selo', async ({
	page,
}) => {
	await montar(page, { correspondentes: [PAULO, RODRIGO] })
	await expect(page.getByRole('radio', { name: /Rodrigo Caldas/ })).toBeChecked()
	await expect(page.getByRole('radio', { name: /Paulo Nunes/ })).not.toBeChecked()

	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo.getByText('Indisponível')).toHaveCount(0)
	await dialogo.getByRole('button', { name: 'Voltar' }).click()
	await expect(dialogo).toHaveCount(0)

	// a marca do rádio é um `span` que cobre o `input`: o clique vai no rótulo, como o da pessoa
	await page.locator('[data-slot="opcao"]', { hasText: 'Paulo Nunes' }).click()
	await expect(page.getByRole('radio', { name: /Paulo Nunes/ })).toBeChecked()
	await atribuir(page).click()
	await expect(dialogo).toBeVisible()
	await expect(dialogo.getByText('Indisponível')).toBeVisible()
})
