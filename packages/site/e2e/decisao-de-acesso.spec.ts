import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Anexo B, P2 do N6 (D01): autorizar o acesso ao documento era um clique só, e recusar pedia o motivo
 * num `window.prompt`. Agora os dois passam por um diálogo, e a recusa só sai com o motivo escrito.
 * A API é falsa, em `page.route`.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}
const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

async function montar(
	page: Page,
	respostaDaDecisao: { status: number; corpo: unknown } = { status: 200, corpo: {} },
	/** Atraso da releitura da D01 depois da decisão, em ms. */
	atrasoDaReleitura = 0,
) {
	const decisoes: { caminho: string; corpo: unknown }[] = []
	let decidida = false
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/hub/gerente/visao-geral') {
			if (decidida && atrasoDaReleitura) await new Promise(r => setTimeout(r, atrasoDaReleitura))
			return responder(route, 200, {
				equipe: { corretoresAtivos: 1, correspondentesAtivos: 1, convitesPendentes: 0 },
				liberacoes: decidida
					? []
					: [
							{
								id: 's1',
								negociacaoId: 'n1',
								cliente: 'Carlos Henrique Lima',
								solicitante: 'Marina Souza',
								motivo: 'reenviar a matrícula',
								criadaEm: new Date().toISOString(),
							},
						],
				desistencias: [],
				pedidosDoTitular: [],
			})
		}
		if (/^\/solicitacoes\/s1\/(aprovar|recusar)$/.test(caminho) && req.method() === 'POST') {
			decisoes.push({ caminho, corpo: JSON.parse(req.postData() ?? '{}') })
			if (respostaDaDecisao.status < 400) decidida = true
			return responder(route, respostaDaDecisao.status, respostaDaDecisao.corpo)
		}
		return responder(route, 404, { error: 'ROTA_FALSA_INEXISTENTE' })
	})
	return decisoes
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test.describe('Hub · decisão do acesso ao documento (D01)', () => {
	test('recusar pede o motivo num diálogo, sem prompt, e só confirma com ele', async ({ page }) => {
		const decisoes = await montar(page)
		let prompts = 0
		page.on('dialog', d => {
			prompts += 1
			void d.dismiss()
		})
		await entrar(page)

		await page.getByRole('button', { name: 'Recusar acesso' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Recusar acesso' })
		const confirmar = dialogo.getByRole('button', { name: 'Recusar acesso' })
		await expect(confirmar).toBeDisabled()
		await dialogo.getByLabel('Motivo (obrigatório, fica na auditoria)').fill(' O contrato já foi registrado ')
		await confirmar.click()

		await expect(dialogo).toHaveCount(0)
		await expect(page.getByText('Carlos Henrique Lima')).toHaveCount(0)
		expect(decisoes).toEqual([
			{ caminho: '/solicitacoes/s1/recusar', corpo: { motivo: 'O contrato já foi registrado' } },
		])
		expect(prompts).toBe(0)
	})

	test('autorizar pergunta antes; cancelar não decide nada', async ({ page }) => {
		const decisoes = await montar(page)
		await entrar(page)

		await page.getByRole('button', { name: 'Autorizar acesso' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Autorizar acesso' })
		await expect(dialogo.getByText(/Marina Souza volta a ver os documentos/)).toBeVisible()
		await dialogo.getByRole('button', { name: 'Cancelar' }).click()
		expect(decisoes).toEqual([])

		await page.getByRole('button', { name: 'Autorizar acesso' }).click()
		await dialogo.getByRole('button', { name: 'Autorizar acesso' }).click()
		await expect(dialogo).toHaveCount(0)
		expect(decisoes).toEqual([{ caminho: '/solicitacoes/s1/aprovar', corpo: {} }])
	})

	test('o diálogo só fecha com a fila já relida, sem o pedido decidido', async ({ page }) => {
		await montar(page, undefined, 1_500)
		await entrar(page)

		await page.getByRole('button', { name: 'Autorizar acesso' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Autorizar acesso' })
		await dialogo.getByRole('button', { name: 'Autorizar acesso' }).click()
		await expect(dialogo).toHaveCount(0, { timeout: 5_000 })
		// fechado antes da releitura, o pedido seguia na fila com "Autorizar acesso" ligado
		expect(await page.getByRole('button', { name: 'Autorizar acesso' }).count()).toBe(0)
	})

	test('a recusa da API aparece dentro do diálogo', async ({ page }) => {
		await montar(page, { status: 409, corpo: { error: 'SOLICITACAO_JA_DECIDIDA' } })
		await entrar(page)

		await page.getByRole('button', { name: 'Autorizar acesso' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Autorizar acesso' })
		await dialogo.getByRole('button', { name: 'Autorizar acesso' }).click()
		await expect(dialogo.getByText('Este pedido já foi decidido.')).toBeVisible()
	})
})
