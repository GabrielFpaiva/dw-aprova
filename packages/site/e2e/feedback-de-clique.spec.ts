import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Varredura de 28/09: botão sem carregamento, duplo clique que dispara duas vezes, aba que pisca a
 * tela inteira e erro de leitura sem saída. `packages/api` não roda aqui: as rotas são mockadas.
 */

const API = 'http://localhost:3101'
const UNIDADE = '44444444-4444-4444-8444-444444444444'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

async function entrarComoGerente(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route('**/equipe/me', route => json(route, { id: 'e2e', nome: 'Ana Lima', papel: 'GERENTE' }))
	await page.route(/\/hub\/gerente\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const estoque = (bloqueadas: number) => ({
	indicadores: {
		unidades: 10,
		disponiveis: 9,
		emNegociacao: 0,
		reservadas: 0,
		vendidasNoMes: 0,
		vendidasNoTotal: 0,
	},
	empreendimentos: [],
	bloqueadas:
		bloqueadas > 0
			? [
					{
						id: UNIDADE,
						unidade: 'Reserva do Vale · T2 · 704',
						motivo: 'Obra',
						desdeEm: '2026-09-20T12:00:00.000Z',
					},
				]
			: [],
})

const pessoa = (nome: string, papel: string) => ({
	id: nome,
	nome,
	email: `${nome.toLowerCase().replace(' ', '.')}@dwaprova.com.br`,
	papel,
	carga: 1,
	ultimaAtividadeEm: null,
	situacao: 'ATIVO',
	acoes: [],
})

const equipe = (pessoas: ReturnType<typeof pessoa>[]) => ({
	indicadores: {
		corretoresAtivos: 1,
		corretoresSemLeadNaSemana: 0,
		correspondentesAtivos: 1,
		cargaMediaDoCorrespondente: 1,
		convitesPendentes: 0,
		conviteMaisAntigoEm: null,
	},
	contagem: { TODOS: 2, CORRETORES: 1, CORRESPONDENTES: 1, ADMINISTRADORES: 0, DESATIVADOS: 0 },
	pessoas,
})

test.describe('Feedback de clique', () => {
	test('"Desbloquear" gira enquanto espera e o duplo clique manda um pedido só', async ({ page }) => {
		await entrarComoGerente(page)
		let liberado = false
		let pedidos = 0
		await page.route(new RegExp(`^${API}/hub/admin/imoveis$`), route =>
			json(route, estoque(liberado ? 0 : 1)),
		)
		await page.route(new RegExp(`^${API}/unidades/${UNIDADE}/liberacao$`), async route => {
			pedidos += 1
			await new Promise(r => setTimeout(r, 600))
			liberado = true
			return json(route, {})
		})

		await page.goto('/dwhub/imoveis')
		const desbloquear = page.getByRole('button', { name: 'Desbloquear' })
		await desbloquear.dblclick()

		await expect(desbloquear).toHaveAttribute('aria-busy', 'true')
		await expect(page.getByRole('progressbar', { name: 'Atualizando' })).toBeVisible()
		await expect(page.getByText('Reserva do Vale · T2 · 704')).toHaveCount(0)
		expect(pedidos).toBe(1)
	})

	test('falha numa ação aparece na tela em vez de sumir calada', async ({ page }) => {
		await entrarComoGerente(page)
		await page.route(new RegExp(`^${API}/hub/admin/imoveis$`), route => json(route, estoque(1)))
		await page.route(new RegExp(`^${API}/unidades/${UNIDADE}/liberacao$`), route =>
			route.fulfill({ status: 500, body: '' }),
		)

		await page.goto('/dwhub/imoveis')
		await page.getByRole('button', { name: 'Desbloquear' }).click()

		await expect(page.locator('.dwhub-erro-flutuante')).toHaveText(
			'Não foi possível concluir. Tente de novo.',
		)
		await expect(page.getByRole('button', { name: 'Desbloquear' })).toBeEnabled()
	})

	test('trocar de aba mantém a lista na tela até a nova chegar', async ({ page }) => {
		await entrarComoGerente(page)
		await page.route(new RegExp(`^${API}/hub/admin/equipe(\\?.*)?$`), async route => {
			const corretores = route.request().url().includes('aba=CORRETORES')
			if (corretores) await new Promise(r => setTimeout(r, 800))
			return json(
				route,
				equipe(
					corretores
						? [pessoa('Carla Dias', 'CORRETOR')]
						: [pessoa('Carla Dias', 'CORRETOR'), pessoa('Bruno Sales', 'CORRESPONDENTE')],
				),
			)
		})

		await page.goto('/dwhub/equipe')
		await expect(page.getByText('Bruno Sales')).toBeVisible()
		await page.getByRole('tab', { name: /Corretores/ }).click()

		// enquanto a aba nova lê: a lista antiga fica, sem esqueleto, e a barra do topo avisa
		await expect(page.getByRole('progressbar', { name: 'Atualizando' })).toBeVisible()
		await expect(page.locator('[data-slot="esqueleto"]')).toHaveCount(0)
		await expect(page.getByText('Bruno Sales')).toBeVisible()

		await expect(page.getByText('Bruno Sales')).toHaveCount(0)
		await expect(page.getByText('Carla Dias')).toBeVisible()
	})

	test('erro ao ler a tela oferece "Tentar de novo"', async ({ page }) => {
		await entrarComoGerente(page)
		let falhar = true
		await page.route(new RegExp(`^${API}/hub/admin/imoveis$`), route =>
			falhar ? route.fulfill({ status: 500, body: '' }) : json(route, estoque(1)),
		)

		await page.goto('/dwhub/imoveis')
		const tentar = page.getByRole('button', { name: 'Tentar de novo' })
		await expect(tentar).toBeVisible()

		falhar = false
		await tentar.click()
		await expect(page.getByText('Reserva do Vale · T2 · 704')).toBeVisible()
	})
})
