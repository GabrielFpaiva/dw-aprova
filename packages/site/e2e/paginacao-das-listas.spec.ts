import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 42 · paginação das listas, na A03 do Gerente (as outras três usam o mesmo componente e o mesmo
 * hook). A carteira tem 132 clientes, 50 por página: "Próxima" pede `?pagina=2`, o texto vira "Mostrando
 * 51–100 de 132", o Voltar do navegador volta à página 1, e trocar de aba volta à página 1. Uma página
 * depois do fim (o link antigo) volta para a última.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`). O contrato da API (50 por página, o total do
 * recorte, o desempate) está no `Paginacao.test.ts` dela.
 */

const API = 'http://localhost:3101'
const TOTAL = 132
const POR_PAGINA = 50

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const cliente = (i: number) => ({
	id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
	nome: `Cliente ${String(i).padStart(3, '0')}`,
	cpf: '•••.318.•••-••',
	unidade: 'Reserva do Vale · T2 · 704',
	corretor: 'Camila Rocha',
	correspondente: null,
	processoId: null,
	atualizadoEm: new Date().toISOString(),
	etapa: 'SEM_NEGOCIACAO',
	credito: null,
	whatsapp: null,
})

/** A A03 com 132 clientes; a aba "Sem negociação" tem 30. Guarda cada caminho pedido. */
async function carteira(page: Page) {
	const pedidos: string[] = []
	await page.route(/\/hub\/admin\/clientes(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(`${url.pathname}${url.search}`)
		const total = url.searchParams.get('aba') === 'SEM_NEGOCIACAO' ? 30 : TOTAL
		const atual = Number(url.searchParams.get('pagina') ?? '1')
		const de = (atual - 1) * POR_PAGINA
		const clientes = Array.from({ length: Math.max(0, Math.min(POR_PAGINA, total - de)) }, (_, i) =>
			cliente(de + i + 1),
		)
		return json(route, {
			contagem: {
				TODOS: TOTAL,
				EM_NEGOCIACAO: 60,
				FINANCIAMENTO: 30,
				CONTRATO_ASSINADO: 12,
				SEM_NEGOCIACAO: 30,
			},
			corretores: [],
			clientes,
			recorte: { credito: null },
			pagina: { atual, porPagina: POR_PAGINA, total },
		})
	})
	return pedidos
}

async function entrarComoGerente(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }),
	)
	await page.route(/\/hub\/(dono|gerente)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
}

const paginacao = (page: Page) => page.getByRole('navigation', { name: 'Páginas da lista' })

test('Próxima pede a página 2, o Voltar volta à 1, e trocar de aba volta à 1', async ({ page }) => {
	const pedidos = await carteira(page)
	await entrarComoGerente(page)
	await page.goto('/dwhub/clientes')

	await expect(paginacao(page)).toContainText('Mostrando 1–50 de 132', { timeout: 30_000 })
	await expect(paginacao(page).getByRole('button', { name: 'Anterior' })).toBeDisabled()

	await paginacao(page).getByRole('button', { name: 'Próxima' }).click()
	await expect(page).toHaveURL(/\/dwhub\/clientes\?pagina=2$/)
	await expect(paginacao(page)).toContainText('Mostrando 51–100 de 132')
	await expect(page.getByText('Cliente 051')).toBeVisible()
	expect(pedidos.at(-1)).toBe('/hub/admin/clientes?pagina=2')

	await paginacao(page).getByRole('button', { name: 'Próxima' }).click()
	await expect(paginacao(page)).toContainText('Mostrando 101–132 de 132')
	await expect(paginacao(page).getByRole('button', { name: 'Próxima' })).toBeDisabled()

	// a página entra no histórico: o Voltar volta à anterior
	await page.goBack()
	await expect(page).toHaveURL(/\/dwhub\/clientes\?pagina=2$/)
	await expect(paginacao(page)).toContainText('Mostrando 51–100 de 132')
	await page.goBack()
	await expect(page).toHaveURL(/\/dwhub\/clientes$/)
	await expect(paginacao(page)).toContainText('Mostrando 1–50 de 132')

	// na página 2, trocar de aba volta à 1: a aba de 30 cabe numa página só
	await paginacao(page).getByRole('button', { name: 'Próxima' }).click()
	await expect(page).toHaveURL(/\?pagina=2$/)
	await page.getByRole('tab', { name: /Sem negociação/ }).click()
	await expect(page).toHaveURL(/\/dwhub\/clientes\?aba=SEM_NEGOCIACAO$/)
	await expect(paginacao(page)).toHaveCount(0)
	expect(pedidos.at(-1)).toBe('/hub/admin/clientes?aba=SEM_NEGOCIACAO')
})

test('o link de uma página depois do fim volta para a última', async ({ page }) => {
	await carteira(page)
	await entrarComoGerente(page)
	await page.goto('/dwhub/clientes?pagina=9')

	await expect(page).toHaveURL(/\/dwhub\/clientes\?pagina=3$/, { timeout: 30_000 })
	await expect(paginacao(page)).toContainText('Mostrando 101–132 de 132')
})

/**
 * Review da #247 (seção 6 da `revisar-pr`): chegar à última página pelo teclado desliga a Próxima, e o
 * botão `disabled` perde o foco, que caía no começo da tela. O foco passa ao outro botão; o mesmo ao
 * chegar à primeira pela Anterior.
 */
test('pelo teclado, chegar à primeira ou à última página deixa o foco na paginação', async ({ page }) => {
	await carteira(page)
	await entrarComoGerente(page)
	await page.goto('/dwhub/clientes?pagina=2')
	await expect(paginacao(page)).toContainText('Mostrando 51–100 de 132', { timeout: 30_000 })

	await paginacao(page).getByRole('button', { name: 'Próxima' }).focus()
	await page.keyboard.press('Enter')
	await expect(paginacao(page)).toContainText('Mostrando 101–132 de 132')
	await expect(paginacao(page).getByRole('button', { name: 'Próxima' })).toBeDisabled()
	await expect(paginacao(page).getByRole('button', { name: 'Anterior' })).toBeFocused()

	await page.keyboard.press('Enter')
	await expect(paginacao(page)).toContainText('Mostrando 51–100 de 132')
	await expect(paginacao(page).getByRole('button', { name: 'Anterior' })).toBeFocused()
	await page.keyboard.press('Enter')
	await expect(paginacao(page)).toContainText('Mostrando 1–50 de 132')
	await expect(paginacao(page).getByRole('button', { name: 'Anterior' })).toBeDisabled()
	await expect(paginacao(page).getByRole('button', { name: 'Próxima' })).toBeFocused()
})
