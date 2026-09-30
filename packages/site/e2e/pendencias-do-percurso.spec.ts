import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * As pendências do percurso da reunião de 29/09 (supertask, A6): os dois verdes da navbar que levavam
 * ao "ainda não implementado" e ganharam diálogo, e o que saiu da navbar até existir.
 *
 * - A07 · "Nova simulação": escolhe o processo e abre a C04 dele (era da C01, que o perdeu na task 55);
 * - B10 · "Iniciar negociação": escolhe o cliente e abre a B07 com `?cliente=`.
 *
 * `packages/api` não roda aqui: toda leitura é mockada em `page.route`. Um pega-tudo responde 500 ao
 * que o teste não previu, para nada sair para a rede e nenhuma tela passar verde por acaso.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({
		status,
		headers: CORS,
		contentType: 'application/json',
		body: JSON.stringify(corpo),
	})
}

async function entrar(page: Page, perfil: { id: string; nome: string; papel: string }) {
	// o pega-tudo vem primeiro: no Playwright, a rota registrada por último tem precedência
	await page.route(new RegExp(`^${API}/`), route => json(route, { error: 'NAO_MOCKADO' }, 500))
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route('**/equipe/me', route => json(route, perfil))
}

/**
 * A primeira visita a uma rota a compila no `next dev`, e com a máquina ocupada isso passa dos 5 s
 * padrão do `expect`: a troca de tela espera mais.
 */
const COMPILACAO = 30_000

async function fazerLogin(page: Page) {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: COMPILACAO })
}

/** Marca o documento: se a navegação recarregar a página, a marca some. */
async function marcarDocumento(page: Page) {
	await page.evaluate(() => {
		;(window as unknown as { semRecarga?: boolean }).semRecarga = true
	})
}
const documentoMarcado = (page: Page) =>
	page.evaluate(() => (window as unknown as { semRecarga?: boolean }).semRecarga === true)

const processoNaFila = (id: string, cliente: string, etapa: string) => ({
	id,
	cliente,
	unidade: `Reserva do Vale · T2 · ${id}`,
	correspondente: 'Rodrigo Caldas',
	protocolo: null,
	paradoDesdeEm: '2026-09-27T12:00:00.000Z',
	etapa,
})

const fila = (processos: unknown[], contagem: Partial<Record<'DOCUMENTOS' | 'SIMULACAO', number>> = {}) => ({
	indicadores: {
		abertos: processos.length,
		diasMediosEmAnalise: 0,
		emPendencia: 0,
		pendenciasAbertas: 0,
		conformesNoMes: 0,
		contratosNoMes: 0,
	},
	contagem: {
		TODOS: 0,
		DOCUMENTOS: 0,
		SIMULACAO: 0,
		...contagem,
		ASSINATURA: 0,
		ENVIADO: 0,
		EM_ANALISE: 0,
		INCONFORME: 0,
	},
	processos,
})

async function entrarComoCorrespondente(page: Page) {
	await entrar(page, { id: 'corresp-e2e', nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' })
	await page.route(new RegExp(`^${API}/hub/correspondente/visao-geral$`), route =>
		json(route, {
			total: 1,
			indicadores: {
				esperamVoce: { simular: 1, enviar: 0 },
				emAnalise: { total: 0, maisAntigoDesdeEm: null },
				pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
			},
			processos: [
				{
					id: 'p-ana',
					cliente: 'Ana Paula Santos',
					unidade: 'Reserva do Vale · T2 · 411',
					protocolo: null,
					paradoDesdeEm: '2026-09-27T12:00:00.000Z',
					etapa: 'DOCUMENTOS_RECEBIDOS',
					situacao: 'SIMULAR',
					acao: 'CADASTRAR_SIMULACAO',
				},
			],
		}),
	)
	await fazerLogin(page)
	await expect(page.getByRole('heading', { name: /Rodrigo/ })).toBeVisible()
}

/** A07 pela navbar, sem recarregar: o "Nova simulação" do correspondente mora nela desde a task 55. */
async function abrirFinanciamentos(page: Page) {
	await page.route(new RegExp(`^${API}/hub/admin/financiamentos$`), route => json(route, fila([])))
	await page.getByRole('navigation', { name: 'Hub' }).getByRole('link', { name: 'Financiamentos' }).click()
	await expect(page).toHaveURL(/\/dwhub\/financiamentos$/, { timeout: COMPILACAO })
}

async function entrarComoCorretor(page: Page) {
	await entrar(page, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
	await fazerLogin(page)
}

test.describe('Pendências do percurso · navbar', () => {
	test('sem sino até a central existir; a busca global voltou (task 22) e busca de verdade', async ({
		page,
	}) => {
		await entrarComoCorrespondente(page)
		const navbar = page.getByRole('navigation', { name: 'Hub' })
		// a C01 não tem verde desde a task 55; a Disponibilidade entrou no menu
		await expect(navbar.getByRole('button', { name: 'Nova simulação' })).toHaveCount(0)
		await expect(navbar.getByRole('link', { name: 'Disponibilidade' })).toHaveAttribute(
			'href',
			'/dwhub/disponibilidade',
		)
		await expect(navbar.getByRole('button', { name: 'Notificações' })).toHaveCount(0)
		// nada de campo que só leva ao "ainda não implementado": é o combobox da G01
		await expect(navbar.getByRole('searchbox')).toHaveCount(0)
		await expect(navbar.getByRole('combobox', { name: 'Buscar por nome ou CPF' })).toBeVisible()
	})
})

test.describe('A07 · Nova simulação pela lista', () => {
	test('escolhe o processo e abre a C04 dele, sem recarregar a página', async ({ page }) => {
		await entrarComoCorrespondente(page)
		await abrirFinanciamentos(page)
		await page.route(new RegExp(`^${API}/hub/admin/financiamentos\\?etapa=DOCUMENTOS$`), route =>
			json(
				route,
				fila([processoNaFila('p-ana', 'Ana Paula Santos', 'DOCUMENTOS_RECEBIDOS')], { DOCUMENTOS: 1 }),
			),
		)
		await page.route(new RegExp(`^${API}/hub/admin/financiamentos\\?etapa=SIMULACAO$`), route =>
			json(
				route,
				fila(
					[
						processoNaFila('p-carlos', 'Carlos Henrique Lima', 'SIMULACAO'),
						// troca de unidade pendente: a fila mostra, mas o processo está em simulação, e a C02
						// e a API aceitam a simulação
						processoNaFila('p-bia', 'Beatriz Nunes', 'AGUARDANDO_TROCA'),
					],
					{ SIMULACAO: 2 },
				),
			),
		)

		await page.getByRole('button', { name: 'Nova simulação' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Nova simulação' })
		await expect(dialogo).toBeVisible()
		const processo = dialogo.getByLabel('Processo')
		await expect(processo.locator('option')).toHaveText([
			'Escolha o processo',
			'Ana Paula Santos · Reserva do Vale · T2 · p-ana',
			'Beatriz Nunes · Reserva do Vale · T2 · p-bia',
			'Carlos Henrique Lima · Reserva do Vale · T2 · p-carlos',
		])
		await expect(dialogo.getByText(/não couberam|não coube/)).toHaveCount(0)
		const abrir = dialogo.getByRole('button', { name: 'Abrir simulação' })
		await expect(abrir).toBeDisabled()

		await processo.selectOption('p-carlos')
		await marcarDocumento(page)
		await abrir.click()
		await expect(page).toHaveURL(/\/dwhub\/financiamentos\/p-carlos\/simulacao$/, { timeout: COMPILACAO })
		expect(await documentoMarcado(page)).toBe(true)
	})

	test('sem processo que aceite simulação, o diálogo diz e não deixa seguir', async ({ page }) => {
		await entrarComoCorrespondente(page)
		await abrirFinanciamentos(page)
		await page.route(new RegExp(`^${API}/hub/admin/financiamentos\\?etapa=(DOCUMENTOS|SIMULACAO)$`), route =>
			json(route, fila([])),
		)
		await page.getByRole('button', { name: 'Nova simulação' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Nova simulação' })
		await expect(dialogo.getByText(/Nenhum processo seu espera simulação agora/)).toBeVisible()
		await expect(dialogo.getByRole('button', { name: 'Abrir simulação' })).toBeDisabled()
		await page.keyboard.press('Escape')
		await expect(dialogo).toHaveCount(0)
	})

	test('a fila traz 50 por etapa: o que não coube é avisado, não some calado', async ({ page }) => {
		await entrarComoCorrespondente(page)
		await abrirFinanciamentos(page)
		const cinquenta = Array.from({ length: 50 }, (_, i) =>
			processoNaFila(`p-${i}`, `Cliente ${String(i).padStart(2, '0')}`, 'DOCUMENTOS_RECEBIDOS'),
		)
		await page.route(new RegExp(`^${API}/hub/admin/financiamentos\\?etapa=DOCUMENTOS$`), route =>
			json(route, fila(cinquenta, { DOCUMENTOS: 53 })),
		)
		await page.route(new RegExp(`^${API}/hub/admin/financiamentos\\?etapa=SIMULACAO$`), route =>
			json(route, fila([], { SIMULACAO: 0 })),
		)
		await page.getByRole('button', { name: 'Nova simulação' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Nova simulação' })
		await expect(dialogo.getByLabel('Processo').locator('option')).toHaveCount(51)
		await expect(
			dialogo.getByText(/Mais 3 processos aceitam simulação e não couberam nesta lista/),
		).toBeVisible()
	})
})

test.describe('B10 · Iniciar negociação pelo estoque', () => {
	test('escolhe o cliente e abre a B07 com ?cliente=, sem recarregar a página', async ({ page }) => {
		await entrarComoCorretor(page)
		await page.route(new RegExp(`^${API}/hub/admin/imoveis$`), route =>
			json(route, {
				empreendimentos: [{ id: 'emp-1', nome: 'Reserva do Vale', disponiveis: 1, capa: null }],
			}),
		)
		await page.route(new RegExp(`^${API}/hub/admin/imoveis/emp-1\\?estado=DISPONIVEL$`), route =>
			json(route, {
				empreendimento: { id: 'emp-1', nome: 'Reserva do Vale' },
				contagem: { TODAS: 1, DISPONIVEL: 1, EM_NEGOCIACAO: 0, RESERVADA: 0, VENDIDA: 0, BLOQUEADA: 0 },
				unidades: [
					{
						id: 'u-411',
						bloco: 'T2',
						numero: '411',
						andar: 4,
						quartos: 3,
						metragem: '76',
						valor: '334000',
						estado: 'DISPONIVEL',
					},
				],
			}),
		)
		const interesse = (id: string, clienteId: string, cliente: string, estado: string) => ({
			id,
			clienteId,
			cliente,
			unidade: `Reserva do Vale · T2 · ${id}`,
			unidadeId: `u-${id}`,
			metragem: '76',
			valor: '334000',
			desdeEm: '2026-09-27T12:00:00.000Z',
			estado,
			visita: null,
		})
		await page.route(new RegExp(`^${API}/hub/corretor/interesses$`), route =>
			json(route, {
				novos: 1,
				interesses: [
					interesse('411', 'c-thiago', 'Thiago Souza', 'UNIDADE_ESCOLHIDA'),
					// ainda sem escolha: o IniciarNegociacao recusaria (INTERESSE_NAO_ESTA_PRONTO)
					interesse('302', 'c-ana', 'Ana Paula Santos', 'RECEBIDO'),
					interesse('704', 'c-davi', 'Davi Moura', 'VISITA_AGENDADA'),
				],
			}),
		)
		await page.route(new RegExp(`^${API}/hub/corretor/negociacao/nova\\?clienteId=c-thiago$`), route =>
			json(route, {
				clienteId: 'c-thiago',
				cliente: 'Thiago Souza',
				opcoes: [
					{
						interesseId: 'i-1',
						unidadeId: 'u-411',
						unidade: 'Reserva do Vale · T2 · 411',
						andar: 4,
						quartos: 3,
						metragem: '76',
						valor: '334000',
						disponivel: true,
						motivo: null,
					},
				],
			}),
		)

		await page.getByRole('navigation', { name: 'Hub' }).getByRole('link', { name: 'Imóveis' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis$/, { timeout: COMPILACAO })
		await expect(page.getByText('T2 · 411')).toBeVisible()

		await page.getByRole('button', { name: 'Iniciar negociação' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Iniciar negociação' })
		const campo = dialogo.getByLabel('Cliente')
		await expect(campo.locator('option')).toHaveText([
			'Escolha o cliente',
			'Thiago Souza · Reserva do Vale · T2 · 411',
		])
		await campo.selectOption('c-thiago')
		await marcarDocumento(page)
		await dialogo.getByRole('button', { name: 'Continuar' }).click()

		await expect(page).toHaveURL(/\/dwhub\/negociacoes\/nova\?cliente=c-thiago$/, { timeout: COMPILACAO })
		await expect(page.getByText('Reserva do Vale · T2 · 411')).toBeVisible()
		expect(await documentoMarcado(page)).toBe(true)
	})
})
