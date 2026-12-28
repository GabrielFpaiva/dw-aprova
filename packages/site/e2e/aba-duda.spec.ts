import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/** Task 130.5 · A aba Duda da Gerente em `/dwhub/leads/duda`. `packages/api` não roda aqui: a API é falsa (`page.route`). */

const API = 'http://localhost:3101'
const json = (route: Route, corpo: unknown, status = 200) =>
	route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
const ha = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString()

/** Entra e devolve o que a API falsa guarda: a chave, quem espera e o que a tela pediu. */
async function entrar(page: Page, { papel = 'GERENTE', falhaAoMudar = false } = {}) {
	const api = {
		ligada: true,
		meses: [] as (string | null)[],
		esperando: [
			{ id: 'c1', nome: 'Edson Ramos', username: 'edson.r', motivo: 'Quis negociar', desde: ha(180) },
			{
				id: 'c2',
				nome: 'Aline Duarte',
				username: null,
				motivo: 'Pediu para falar com uma pessoa',
				desde: ha(11),
			},
		],
	}
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'e2e', nome: 'Bia Costa', papel }))
	await page.route(/\/hub\/(dono|corretor)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/hub\/gerente\/duda(\?.*)?$/, route => {
		api.meses.push(new URL(route.request().url()).searchParams.get('mes'))
		return json(route, {
			agora: new Date().toISOString(),
			mes: '2026-12',
			ligada: api.ligada,
			ligadaNoServidor: true,
			conversas: 142,
			primeiraRespostaSegundos: 41,
			foraDoHorario: 63,
			viraramLead: 58,
			porHora: [3, 1, 1, 0, 0, 1, 2, 4, 6, 8, 9, 8, 10, 9, 7, 7, 7, 8, 9, 10, 11, 9, 7, 5],
			desfechos: {
				VIROU_LEAD: 58,
				SO_OLHANDO: 38,
				SEM_INTERESSE: 12,
				COM_A_EQUIPE: 15,
				CONVERSANDO: 9,
				PAROU_DE_RESPONDER: 10,
			},
			esperando: api.esperando,
		})
	})
	await page.route(`${API}/atendimento/duda/chave`, route => {
		if (route.request().method() === 'OPTIONS') return route.fallback()
		if (falhaAoMudar) return json(route, { code: 'ERRO_INESPERADO' }, 500)
		api.ligada = route.request().postDataJSON().ligada
		return json(route, { ligada: api.ligada })
	})
	await page.route(/\/atendimento\/conversas\/[^/]+\/resolver$/, route => {
		const id = route.request().url().split('/').at(-2)
		api.esperando = api.esperando.filter(p => p.id !== id)
		return json(route, { resolvido: true })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('bia@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
	return api
}
const chave = (page: Page) => page.getByRole('switch', { name: 'Duda', exact: true })
const espera = (page: Page) => page.getByRole('region', { name: 'Esperando alguém da equipe' })

test('desligar pergunta antes; religar vai direto', async ({ page }) => {
	const api = await entrar(page)
	await page.goto('/dwhub/leads/duda')
	await expect(chave(page)).toBeChecked()

	await chave(page).click()
	const dialogo = page.getByRole('dialog', { name: 'Desligar a Duda no Direct?' })
	await dialogo.getByRole('button', { name: 'Cancelar' }).click()
	await expect(dialogo).toBeHidden()
	await expect(chave(page)).toBeChecked()
	expect(api.ligada).toBe(true)

	await chave(page).click()
	await dialogo.getByRole('button', { name: 'Desligar' }).click()
	await expect(dialogo).toBeHidden()
	await expect(chave(page)).not.toBeChecked()

	await chave(page).click()
	await expect(chave(page)).toBeChecked()
	expect(api.ligada).toBe(true)
})

test('a falha ao desligar fica no diálogo, e a chave segue ligada', async ({ page }) => {
	await entrar(page, { falhaAoMudar: true })
	await page.goto('/dwhub/leads/duda')
	await chave(page).click()
	const dialogo = page.getByRole('dialog', { name: 'Desligar a Duda no Direct?' })
	await dialogo.getByRole('button', { name: 'Desligar' }).click()
	await expect(dialogo.getByRole('alert')).toBeVisible()
	await dialogo.getByRole('button', { name: 'Cancelar' }).click()
	await expect(chave(page)).toBeChecked()
})

test('"Já resolvi" tira a pessoa da lista, e o foco fica no painel', async ({ page }) => {
	await entrar(page)
	await page.goto('/dwhub/leads/duda')
	await expect(espera(page).getByRole('listitem')).toHaveCount(2)
	await espera(page).getByRole('button', { name: 'Já resolvi o atendimento de Edson Ramos' }).press('Enter')
	await expect(espera(page).getByRole('listitem')).toHaveCount(1)
	await expect(espera(page).getByRole('heading', { name: 'Esperando alguém da equipe' })).toBeFocused()
	await espera(page).getByRole('button', { name: /Aline/ }).click()
	await expect(espera(page)).toContainText('Ninguém esperando agora.')
})

test('o mês mora na URL e vai à API', async ({ page }) => {
	const api = await entrar(page)
	await page.goto('/dwhub/leads/duda')
	await page.getByRole('button', { name: /Escolher o mês/ }).click()
	await page.getByRole('option').nth(1).click()
	await expect(page).toHaveURL(/\?mes=\d{4}-\d{2}$/)
	await expect.poll(() => api.meses.at(-1)).toMatch(/^\d{4}-\d{2}$/)
})

test('o corretor não abre a aba', async ({ page }) => {
	const api = await entrar(page, { papel: 'CORRETOR' })
	await page.goto('/dwhub/leads/duda')
	await expect(page.locator('.dwhub-tela-corpo, main, body').first()).toBeVisible()
	await expect(chave(page)).toHaveCount(0)
	expect(api.meses).toEqual([])
})

for (const largura of [1440, 390, 360]) {
	test(`a ${largura} px cabe na largura, com as abas à vista`, async ({ page }) => {
		await page.setViewportSize({ width: largura, height: 900 })
		await entrar(page)
		await page.goto('/dwhub/leads/duda')
		await expect(espera(page)).toBeVisible()
		await expect(page.getByRole('navigation', { name: 'Telas de leads' })).toBeVisible()
		// no computador, o interruptor com nome na linha do mês; no celular, sem nome na linha das abas
		const doMes = await page.getByRole('button', { name: /^Escolher o mês/ }).boundingBox()
		const dasAbas = await page.getByRole('navigation', { name: 'Telas de leads' }).boundingBox()
		const daChave = await page.locator('.dwhub-duda-chave').boundingBox()
		const vizinho = largura <= 390 ? dasAbas : doMes
		expect(daChave?.y).toBeCloseTo(vizinho?.y ?? Number.NaN, 0)
		const nome = await page.locator('.dwhub-duda-chave-nome').boundingBox()
		if (largura <= 390) expect(nome?.width).toBeLessThanOrEqual(1)
		else expect(nome?.width).toBeGreaterThan(20)
		// 20h, com 11 pessoas num eixo de 12: a coluna aparece, e na altura certa
		const coluna = await page.getByTitle('20h: 11').locator('.dwhub-duda-coluna').boundingBox()
		expect(coluna?.width).toBeGreaterThan(4)
		expect(coluna?.height).toBeCloseTo((160 * 11) / 12, -1)
		const sobra = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		)
		expect(sobra).toBeLessThanOrEqual(0)
	})
}

test('a releitura que falha depois da ação não desfaz o que a API confirmou', async ({ page }) => {
	await entrar(page)
	await page.goto('/dwhub/leads/duda')
	await expect(espera(page)).toContainText('Edson Ramos')
	await page.route(/\/hub\/gerente\/duda(\?.*)?$/, route => route.fulfill({ status: 500, body: '' }))
	await page.getByRole('button', { name: 'Já resolvi o atendimento de Edson Ramos' }).click()
	await expect(espera(page)).not.toContainText('Edson Ramos')
	await chave(page).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Desligar' }).click()
	await expect(page.getByRole('dialog')).toHaveCount(0)
	await expect(chave(page)).not.toBeChecked()
})
