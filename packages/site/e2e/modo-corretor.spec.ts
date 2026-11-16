import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 118, passo 3 (C-14): a gerente atende como corretor. Ela escolhe "Atender como corretor" nas Configurações (no
 * menu do avatar até a task 124), o Hub recarrega com as telas do corretor e toda chamada leva `X-Hub-Modo: corretor`;
 * o "Voltar ao modo gerente" do aviso do modo, em toda tela, desfaz.
 * A API é falsa (`page.route`): responde pelo cabeçalho, como o `papelEfetivo` da API de verdade.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

async function montarApi(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route => {
		const noModo = route.request().headers()['x-hub-modo'] === 'corretor'
		return json(route, {
			id: 'g1',
			nome: 'Ana Lima',
			papel: noModo ? 'CORRETOR' : 'GERENTE',
			podeAtuarComoCorretor: true,
			noModoCorretor: noModo,
		})
	})
	const modoDasVisoesDoCorretor: (string | undefined)[] = []
	await page.route(/\/hub\/corretor\/visao-geral/, route => {
		modoDasVisoesDoCorretor.push(route.request().headers()['x-hub-modo'])
		return route.fulfill({ status: 500, body: '' })
	})
	await page.route(/\/hub\/dono\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(`${API}/regras-operacionais`, route =>
		json(route, {
			prazos: {
				leadSemContatoDias: 2,
				processoParadoDias: 10,
				clienteSemContatoDias: 7,
				acessoAposFimDias: 30,
			},
			limiteDeArquivoMb: 10,
			tetoDeArquivoMb: 50,
			fixos: { prazoExigenciaDias: 5 },
			distribuicao: {
				correspondenteAutomatico: true,
				corretorTrocaCorrespondente: false,
				leadSemCodigoNaFila: true,
				corretorLiberaLead: true,
			},
			atualizadaEm: null,
			atualizadaPor: null,
			comissaoPercentual: null,
		}),
	)
	return modoDasVisoesDoCorretor
}

async function entrar(page: Page) {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
}

test('a gerente entra no modo corretor pelas Configurações e volta ao modo gerente pelo aviso', async ({
	page,
}) => {
	const modoDasVisoesDoCorretor = await montarApi(page)
	await entrar(page)
	const navegacao = page.getByRole('navigation').first()
	await expect(navegacao.getByRole('link', { name: 'Equipe' })).toBeVisible({ timeout: 30_000 })

	await page.goto('/dwhub/regras')
	await page.getByRole('button', { name: 'Atender como corretor' }).click({ timeout: 30_000 })

	await expect(navegacao.getByRole('link', { name: 'Leads' })).toBeVisible({ timeout: 30_000 })
	await expect(navegacao.getByRole('link', { name: 'Equipe' })).toHaveCount(0)
	await expect.poll(() => modoDasVisoesDoCorretor.at(-1)).toBe('corretor')
	// task 124: o menu do avatar não tem mais o modo
	await page.getByRole('button', { name: 'Perfil' }).click()
	await expect(page.locator('.dwhub-perfil-menu')).toBeVisible()
	await expect(page.locator('.dwhub-perfil-menu').getByText(/modo/)).toHaveCount(0)
	await page.keyboard.press('Escape')

	await page
		.getByRole('region', { name: 'Aviso do modo corretor' })
		.getByRole('button', { name: 'Voltar ao modo gerente' })
		.click()

	await expect(navegacao.getByRole('link', { name: 'Equipe' })).toBeVisible({ timeout: 30_000 })
	expect(await page.evaluate(() => localStorage.getItem('dwhub.modo'))).toBeNull()
})

/** C-12b: no modo, a tela do Gerente (o favorito, o link do e-mail) cai na recusa, e o botão reabre ela no modo gerente. */
test('no modo, a tela do Gerente recusa e o "Voltar ao modo gerente" reabre a mesma tela', async ({
	page,
}) => {
	await montarApi(page)
	await page.route(new RegExp(`^${API}/hub/admin/equipe`), route => route.fulfill({ status: 500, body: '' }))
	await entrar(page)
	await page.evaluate(() => localStorage.setItem('dwhub.modo', 'corretor'))

	await page.goto('/dwhub/equipe')
	await expect(page).toHaveURL(/\/dwhub\/sem-permissao\?.*destino=%2Fdwhub%2Fequipe/, { timeout: 30_000 })
	await expect(page.getByText('Esta área é do modo gerente.')).toBeVisible()
	await expect(page.getByText('fale com o Gerente')).toHaveCount(0)

	await page.getByRole('button', { name: 'Voltar ao modo gerente' }).click()
	await expect(page).toHaveURL(/\/dwhub\/equipe$/, { timeout: 30_000 })
	expect(await page.evaluate(() => localStorage.getItem('dwhub.modo'))).toBeNull()
})

/** Review da task 118 (P2-1): no modo, o link de gerente para o cliente de outro corretor dá 404; o botão reabre a tela. */
test('no modo, o cliente de outro corretor diz que está fora da carteira, com "Voltar ao modo gerente"', async ({
	page,
}) => {
	await montarApi(page)
	await page.route(new RegExp(`^${API}/.*clientes/c-de-outro`), route =>
		route.request().headers()['x-hub-modo'] === 'corretor'
			? json(route, { error: 'CLIENTE_NAO_ENCONTRADO' }, 404)
			: route.fulfill({ status: 500, body: '' }),
	)
	await entrar(page)
	await page.evaluate(() => localStorage.setItem('dwhub.modo', 'corretor'))

	await page.goto('/dwhub/clientes/c-de-outro')
	await expect(page.getByText('No modo corretor, você vê só a sua carteira.')).toBeVisible({
		timeout: 30_000,
	})
	// o da falha, que reabre esta tela; o do aviso do modo (task 124) volta ao início
	await page.getByRole('alert').getByRole('button', { name: 'Voltar ao modo gerente' }).click()

	await expect(page).toHaveURL(/\/dwhub\/clientes\/c-de-outro$/)
	await expect(page.getByRole('navigation').first().getByRole('link', { name: 'Equipe' })).toBeVisible({
		timeout: 30_000,
	})
	expect(await page.evaluate(() => localStorage.getItem('dwhub.modo'))).toBeNull()
})
