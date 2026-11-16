import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 28 (decisão de 12/10): o "Ver detalhe" de cada linha da A12 abre o painel à direita com o que a
 * trilha gravou; Esc e "Fechar" voltam à lista. Sem leitura nova: a API é falsa e só serve a lista.
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '4f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

const json = (route: Route, corpo: unknown) =>
	route.fulfill({
		status: 200,
		contentType: 'application/json',
		headers: { 'access-control-allow-origin': '*' },
		body: JSON.stringify(corpo),
	})

async function abrirAuditoria(page: Page) {
	const leituras: string[] = []
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Ana Lima', papel: 'GERENTE' }),
	)
	await page.route(/\/hub\/(gerente|dono)\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(new RegExp(`^${API}/hub/admin/auditoria`), route => {
		leituras.push(route.request().url())
		return json(route, {
			total: 2,
			autores: [],
			eventos: [
				{
					id: 'ev1',
					em: '2026-08-20T11:20:00.000Z',
					acao: 'trocar_unidade',
					entidade: 'negociacao',
					entidadeId: NEGOCIACAO,
					autor: 'Gabriel Ferreira',
					papel: 'GERENTE',
					cliente: 'Carlos Henrique Lima',
					dados: { motivo: 'o cliente pediu um andar mais alto', campoNovo: 'valor novo' },
				},
				{
					id: 'ev2',
					em: '2026-08-20T10:00:00.000Z',
					acao: 'aprovar_documento',
					entidade: 'documento',
					entidadeId: 'd1',
					autor: null,
					papel: null,
					cliente: null,
					dados: {},
				},
			],
		})
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
	await page.goto('/dwhub/auditoria')
	await expect(page.getByText('2 eventos no período')).toBeVisible({ timeout: 30_000 })
	return leituras
}

test.describe('A12 · detalhe de um evento', () => {
	test('a linha abre o painel com o que a trilha gravou, e o Esc devolve o foco à linha', async ({
		page,
	}) => {
		const leituras = await abrirAuditoria(page)
		const antes = leituras.length
		const verDetalhe = page.getByRole('button', { name: 'Ver detalhe' }).first()

		await verDetalhe.click()
		const painel = page.getByRole('dialog')
		await expect(painel).toBeVisible()
		await expect(painel.getByText('20/08/2026 · 08:20')).toBeVisible()
		await expect(painel.getByText('Gabriel Ferreira · Gerente')).toBeVisible()
		await expect(painel.getByRole('link', { name: 'Abrir a negociação' })).toHaveAttribute(
			'href',
			`/dwhub/negociacoes/${NEGOCIACAO}`,
		)
		await expect(painel.getByText('o cliente pediu um andar mais alto', { exact: true })).toBeVisible()
		// a chave sem rótulo sai com o nome cru (decisão de 12/10)
		await expect(painel.getByText('campoNovo')).toBeVisible()
		// sem leitura nova: o painel usa o que a lista trouxe
		expect(leituras.length).toBe(antes)

		await page.keyboard.press('Escape')
		await expect(painel).toHaveCount(0)
		await expect(verDetalhe).toBeFocused()
	})

	test('o evento do sistema, sem cliente nem dados, fecha pelo botão', async ({ page }) => {
		await abrirAuditoria(page)

		await page.getByRole('button', { name: 'Ver detalhe' }).nth(1).click()
		const painel = page.getByRole('dialog')
		await expect(painel.getByText('Sistema', { exact: true })).toBeVisible()
		await expect(painel.getByText('Dados registrados')).toHaveCount(0)
		await expect(painel.getByRole('link')).toHaveCount(0)
		await painel.getByRole('button', { name: 'Fechar' }).click()
		await expect(painel).toHaveCount(0)
	})

	test('a navbar não tem mais o "Ver detalhe" solto', async ({ page }) => {
		await abrirAuditoria(page)
		// a ação da tela é o botão flutuante (task 124): a auditoria não tem nenhuma
		await expect(page.locator('.dwhub-botao-flutuante')).toHaveCount(0)
	})

	/**
	 * Review da #257 (Codex): o painel guardava o id do evento. A página trocada o escondia, mas voltar a uma
	 * lista com o evento (Voltar/Avançar) o reabria sozinho, tomando o foco. Fora da lista, a escolha some.
	 */
	test('o painel fechado pela troca de página não volta sozinho', async ({ page }) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
		await page.route(`${API}/equipe/me`, route =>
			json(route, { id: 'e2e', nome: 'Ana Lima', papel: 'GERENTE' }),
		)
		await page.route(/\/hub\/(gerente|dono)\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
		const ev = (id: string) => ({
			id,
			em: '2026-08-20T11:20:00.000Z',
			acao: 'trocar_unidade',
			entidade: 'negociacao',
			entidadeId: NEGOCIACAO,
			autor: 'Gabriel Ferreira',
			papel: 'GERENTE',
			cliente: `Cliente ${id}`,
			dados: { motivo: `motivo ${id}` },
		})
		await page.route(new RegExp(`^${API}/hub/admin/auditoria`), route => {
			const atual = Number(new URL(route.request().url()).searchParams.get('pagina') ?? '1')
			return json(route, {
				total: 4,
				autores: [],
				eventos: atual === 1 ? [ev('ev1'), ev('ev2')] : [ev('ev3'), ev('ev4')],
				pagina: { atual, porPagina: 2, total: 4 },
			})
		})
		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('ana@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()
		await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
		await page.goto('/dwhub/auditoria')
		await expect(page.getByText('Cliente ev1')).toBeVisible({ timeout: 30_000 })

		// a página 2 entra no histórico, e o Voltar traz a 1
		await page
			.getByRole('navigation', { name: 'Páginas da lista' })
			.getByRole('button', { name: 'Próxima' })
			.click()
		await expect(page.getByText('Cliente ev3')).toBeVisible()
		await page.goBack()
		await expect(page.getByText('Cliente ev1')).toBeVisible()

		await page.getByRole('button', { name: 'Ver detalhe' }).first().click()
		await expect(page.getByRole('dialog')).toBeVisible()
		// o Avançar tira o evento da lista, e o painel some
		await page.goForward()
		await expect(page.getByText('Cliente ev3')).toBeVisible()
		await expect(page.getByRole('dialog')).toHaveCount(0)
		// voltar à lista que tem o evento não reabre o painel
		await page.goBack()
		await expect(page.getByText('Cliente ev1').first()).toBeVisible()
		await expect(page.getByRole('dialog')).toHaveCount(0)
	})
})
