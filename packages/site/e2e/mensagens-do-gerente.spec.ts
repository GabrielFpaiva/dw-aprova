import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * As mensagens do Gerente que antes mentiam ou caíam no texto genérico (task 101, A22 e B1):
 *   - Novo empreendimento: o 500 depois do commit (`SAIDA_INVALIDA`) não convida a repetir, porque criaria
 *     o empreendimento em dobro;
 *   - D01: um 409 fora do mapa é o pedido ter mudado; a tela relê a fila e só promete "lista atualizada"
 *     se a releitura veio.
 *
 * A API é falsa (`page.route`), com um pega-tudo que responde 500 para o que o teste não previu.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

async function entrarComoGerente(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

/* ---------------------------------------------------------------- A22 */

test('novo empreendimento: o 500 depois do commit diz que pode ter sido concluído, sem convidar a repetir', async ({
	page,
}) => {
	const posts: unknown[] = []
	await page.route('https://viacep.com.br/**', route => route.fulfill({ status: 404, body: '{}' }))
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/empreendimentos' && req.method() === 'POST') {
			posts.push(req.postDataJSON())
			return responder(route, 500, { error: 'SAIDA_INVALIDA' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA' })
	})
	await entrarComoGerente(page)
	await page.goto('/dwhub/imoveis/novo')

	await page.getByLabel('Nome do empreendimento').fill('Mirante')
	await page.getByLabel('CEP').fill('58038000')
	await page.getByLabel('Logradouro').fill('Avenida Cabo Branco')
	await page.getByLabel('Número', { exact: true }).fill('1')
	await page.getByLabel('Bairro').fill('Cabo Branco')
	await page.getByLabel('Cidade').fill('João Pessoa')
	await page.getByLabel('UF').fill('PB')
	await page.getByRole('button', { name: 'Criar empreendimento' }).click()

	await expect(
		page.getByText(
			'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo.',
		),
	).toBeVisible()
	expect(posts).toHaveLength(1)
	await expect(page.getByText(/tente de novo/i)).toHaveCount(0)
	await expect(page).toHaveURL(/\/dwhub\/imoveis\/novo$/)
})

/* ---------------------------------------------------------------- B1 */

async function montarD01(page: Page, releituraFalha: boolean) {
	const estado = { leituras: 0, decidiu: false }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/hub/dono/visao-geral') {
			estado.leituras += 1
			if (estado.decidiu && releituraFalha) return responder(route, 500, { error: 'FALHA' })
			return responder(route, 200, {
				equipe: { corretoresAtivos: 1, correspondentesAtivos: 1, convitesPendentes: 0 },
				liberacoes: [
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
		if (caminho === '/solicitacoes/s1/aprovar' && req.method() === 'POST') {
			estado.decidiu = true
			return responder(route, 409, { error: 'ESTADO_FORA_DO_MAPA' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA' })
	})
	return estado
}

async function aprovar(page: Page) {
	await page.getByRole('button', { name: 'Autorizar acesso' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Autorizar acesso' })
	await dialogo.getByRole('button', { name: 'Autorizar acesso' }).click()
	return dialogo
}

test('D01: um 409 fora do mapa diz que o pedido mudou e a fila é relida', async ({ page }) => {
	const api = await montarD01(page, false)
	await entrarComoGerente(page)
	await expect(page.getByText('Carlos Henrique Lima')).toBeVisible()
	const antes = api.leituras

	const dialogo = await aprovar(page)

	await expect(
		dialogo.getByText('Este pedido mudou e não pode mais ser decidido. A lista foi atualizada.'),
	).toBeVisible()
	expect(api.leituras).toBeGreaterThan(antes)
})

test('D01: se a releitura também falha, o texto manda atualizar a página e não promete a lista nova', async ({
	page,
}) => {
	const api = await montarD01(page, true)
	await entrarComoGerente(page)
	await expect(page.getByText('Carlos Henrique Lima')).toBeVisible()
	const antes = api.leituras

	const dialogo = await aprovar(page)

	await expect(
		dialogo.getByText(
			'Este pedido mudou e não pode mais ser decidido. Atualize a página para ver a situação de agora.',
		),
	).toBeVisible()
	await expect(page.getByText('A lista foi atualizada')).toHaveCount(0)
	expect(api.leituras).toBeGreaterThan(antes)
})
