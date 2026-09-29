import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * N1 · Navegação sem recarregar a página (anexo B, item 1, da supertask de 29/09). A linha da
 * `Tabela` e os botões do Hub navegavam com `window.location`: cada clique carregava o documento de
 * novo, com a splash, o perfil relido e o cache das leituras apagado.
 *
 * O percurso é o do corretor na reunião: da carteira ao cliente, do cliente ao estoque, o interesse
 * registrado e a volta ao cliente, e dali a abrir a negociação. O documento carrega uma vez, no
 * `goto` do login.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`) e tem estado, como em
 * `documentos-do-corretor.spec.ts`.
 */

/** A API falsa (`NEXT_PUBLIC_API_URL` do `playwright.config.ts`). Prender o host evita casar a própria página. */
const API = 'http://localhost:3101'
const CLIENTE = '11111111-1111-4111-8111-111111111111'
const EMPREENDIMENTO = '22222222-2222-4222-8222-222222222222'
const UNIDADE = '33333333-3333-4333-8333-333333333333'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const CARTEIRA = {
	contagem: { TODOS: 1, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 0, SEM_NEGOCIACAO: 1 },
	clientes: [
		{
			id: CLIENTE,
			nome: 'Bruno Sales',
			cpf: '123.456.789-00',
			unidade: null,
			correspondente: null,
			atualizadoEm: '2026-09-28T12:00:00.000Z',
			etapa: 'SEM_NEGOCIACAO',
			telefone: null,
			negociacaoId: null,
		},
	],
}

function detalhe(comInteresse: boolean) {
	return {
		cliente: {
			id: CLIENTE,
			nome: 'Bruno Sales',
			cpf: '123.456.789-00',
			telefone: null,
			telefoneParaContato: null,
			desdeEm: '2026-08-01T12:00:00.000Z',
			etapa: comInteresse ? 'INTERESSE_RECEBIDO' : 'SEM_NEGOCIACAO',
		},
		contagem: { interesses: comInteresse ? 1 : 0, documentos: 0, visitas: 0, historico: 0 },
		jornada: [],
		responsaveis: [{ papel: 'CORRETOR', nome: 'Ana Lima' }],
		unidade: null,
		negociacaoId: null,
	}
}

const UNIDADES = {
	empreendimento: { id: EMPREENDIMENTO, nome: 'Reserva do Vale' },
	contagem: { TODAS: 1, DISPONIVEL: 1, EM_NEGOCIACAO: 0, RESERVADA: 0, VENDIDA: 0, BLOQUEADA: 0 },
	unidades: [
		{
			id: UNIDADE,
			bloco: 'T2',
			numero: '704',
			andar: 7,
			quartos: 2,
			metragem: '78',
			valor: '342000',
			estado: 'DISPONIVEL',
		},
	],
}

/**
 * A API do corretor, com o interesse como estado. `atrasoDaReleitura` segura a leitura do cliente
 * depois do interesse: é a janela em que uma tela sem releitura mostraria o cliente de antes.
 */
async function montarApi(page: Page, { atrasoDaReleituraMs = 0 } = {}) {
	let comInteresse = false
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Ana Lima', papel: 'CORRETOR' }),
	)
	// a raiz do Hub: vazia, só para o login terminar numa tela carregada
	await page.route(`${API}/hub/corretor/visao-geral`, route => route.fulfill({ status: 500, body: '' }))
	await page.route(new RegExp(`^${API}/hub/corretor/clientes(\\?.*)?$`), route => json(route, CARTEIRA))
	await page.route(new RegExp(`^${API}/hub/admin/clientes/${CLIENTE}$`), async route => {
		if (comInteresse && atrasoDaReleituraMs) await new Promise(r => setTimeout(r, atrasoDaReleituraMs))
		return json(route, detalhe(comInteresse))
	})
	await page.route(new RegExp(`^${API}/hub/admin/clientes/${CLIENTE}/interesses$`), route =>
		json(route, { interesses: [] }),
	)
	await page.route(`${API}/hub/admin/imoveis`, route =>
		json(route, {
			empreendimentos: [{ id: EMPREENDIMENTO, nome: 'Reserva do Vale', disponiveis: 1, capa: null }],
		}),
	)
	await page.route(new RegExp(`^${API}/hub/admin/imoveis/${EMPREENDIMENTO}(\\?.*)?$`), route =>
		json(route, UNIDADES),
	)
	await page.route(`${API}/clientes/${CLIENTE}/interesses`, route => {
		if (route.request().method() !== 'POST') return route.fallback()
		comInteresse = true
		return json(route, { id: 'interesse-1' }, 201)
	})
}

/** Conta os `load` do documento: cada um é a página inteira carregando de novo. */
function contarCarregamentos(page: Page): { total: number } {
	const contagem = { total: 0 }
	page.on('load', () => {
		contagem.total++
	})
	return contagem
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test.describe('Hub · navegação sem recarregar a página', () => {
	test('um percurso de 5 cliques carrega o documento uma vez só', async ({ page }) => {
		const carregamentos = contarCarregamentos(page)
		await montarApi(page)
		await entrar(page)

		// 1. a navbar leva à carteira
		await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
		await expect(page).toHaveURL(/\/dwhub\/clientes$/)

		// 2. a linha da Tabela, clicada fora do link do nome, abre o cliente
		await page.locator('.dwhub-tabela-linha', { hasText: 'Bruno Sales' }).getByText('123.456.789-00').click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(page.getByText('Sem negociação').first()).toBeVisible()

		// 3. "Registrar interesse" leva ao estoque em modo de escolha
		await page.getByRole('button', { name: 'Registrar interesse' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/imoveis\\?cliente=${CLIENTE}$`))

		// 4. registrar o interesse na unidade escreve e volta ao cliente
		await page.getByText('Registrar interesse').click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(page.getByText('Interesse recebido').first()).toBeVisible()

		// 5. "Abrir negociação" leva ao estoque, agora para abrir
		await page.getByRole('button', { name: 'Abrir negociação' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/imoveis\\?cliente=${CLIENTE}&abrir=1$`))
		await expect(page.getByText('Abrir negociação')).toBeVisible()

		expect(carregamentos.total).toBe(1)
	})

	/**
	 * Com a página recarregando, o cache morria e o cliente vinha da API. Sem recarga, o detalhe lido
	 * no passo 2 ainda está no cache: a tela relê antes de voltar, senão abriria com o cliente sem o
	 * interesse que acabou de ser registrado.
	 */
	test('depois de registrar o interesse, o cliente abre já com ele, sem mostrar o de antes', async ({
		page,
	}) => {
		await montarApi(page, { atrasoDaReleituraMs: 1500 })
		await entrar(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)
		await expect(page.getByText('Sem negociação').first()).toBeVisible()
		await page.getByRole('button', { name: 'Registrar interesse' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/imoveis\\?cliente=${CLIENTE}$`))

		await page.getByText('Registrar interesse').click()

		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		// no primeiro quadro do cliente, a etapa já é a nova: nada do "Sem negociação" lido antes
		await expect(page.getByText('Sem negociação')).toHaveCount(0, { timeout: 200 })
		await expect(page.getByText('Interesse recebido').first()).toBeVisible({ timeout: 200 })
	})

	test('um controle ainda sem destino leva à G06 sem recarregar, e o Voltar volta', async ({ page }) => {
		const carregamentos = contarCarregamentos(page)
		await montarApi(page)
		await entrar(page)

		await page.getByRole('navigation').getByRole('link', { name: 'Imóveis' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis$/)
		// a ação da navbar do estoque do corretor ainda é uma pendência (`pendente()`)
		await page.getByRole('button', { name: 'Iniciar negociação' }).click()
		await expect(page).toHaveURL(/\/dwhub\/em-construcao\/iniciar-negociacao-pelo-estoque$/)

		// o `referrer` é o do login; quem diz que o passo anterior é do Hub é a navegação no client
		await page.getByRole('button', { name: 'Voltar' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis$/)

		expect(carregamentos.total).toBe(1)
	})
})
