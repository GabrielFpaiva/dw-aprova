import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B16 · O cliente cuja negociação foi cancelada (task 44, item 4). As abas Negociação e Financiamento
 * diziam "Este cliente ainda não tem negociação aberta." a quem teve uma. Agora dizem qual foi cancelada
 * e quando, com o link para a B08 dela.
 */

const API = 'http://localhost:3101'
const CLIENTE = '00000000-0000-4000-8000-00000000000c'
const CANCELADA = '00000000-0000-4000-8000-00000000000d'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

function leituraDaB16(negociacaoCancelada: unknown, negociacaoDeOutroCorretor: unknown = null) {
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
		negociacaoCancelada,
		negociacaoDeOutroCorretor,
	}
}

const B08_DA_CANCELADA = {
	negociacao: {
		id: CANCELADA,
		clienteId: CLIENTE,
		cliente: 'Ana Paula Santos',
		unidade: 'Reserva do Vale · T2 · 704',
		valor: '342000.00',
		situacao: 'CANCELADA',
		iniciadaEm: '2026-08-18T12:00:00.000Z',
	},
	etapa: 'CANCELADA',
	telefone: '83999994821',
	jornada: [],
	unidade: { empreendimento: 'Reserva do Vale', bloco: 'T2', numero: '704' },
	financiamento: null,
	pendencia: null,
	documentacaoQueFalta: [],
}

async function montar(page: Page, negociacaoCancelada: unknown, negociacaoDeOutroCorretor: unknown = null) {
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === `/hub/admin/clientes/${CLIENTE}`)
			return responder(route, 200, leituraDaB16(negociacaoCancelada, negociacaoDeOutroCorretor))
		if (caminho === `/hub/corretor/negociacoes/${CANCELADA}`) return responder(route, 200, B08_DA_CANCELADA)
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
}

async function entrarComoCorretor(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test('a aba Negociação diz que a negociação foi cancelada, e o link abre a B08 dela', async ({ page }) => {
	await montar(page, {
		id: CANCELADA,
		unidade: 'Reserva do Vale · T2 · 704',
		canceladaEm: '2026-08-20T13:00:00.000Z',
	})
	await entrarComoCorretor(page)
	await page.goto(`/dwhub/clientes/${CLIENTE}`)

	await page.getByRole('tab', { name: /Negociação/ }).click()
	await expect(
		page.getByText('A negociação de Reserva do Vale · T2 · 704 foi cancelada em 20/08/2026.'),
	).toBeVisible()
	await expect(page.getByText('ainda não tem negociação')).toHaveCount(0)

	await page.getByRole('button', { name: 'Ver negociação cancelada' }).click()
	await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${CANCELADA}$`))
})

test('quem nunca teve negociação lê que ainda não tem, sem o "aberta"', async ({ page }) => {
	await montar(page, null)
	await entrarComoCorretor(page)
	await page.goto(`/dwhub/clientes/${CLIENTE}`)

	await page.getByRole('tab', { name: /Financiamento/ }).click()
	await expect(page.getByText('Este cliente ainda não tem negociação.', { exact: true })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Ver negociação cancelada' })).toHaveCount(0)
})

/** Review da task 44: a entregue fica com o corretor antigo na troca de carteira, e o novo não a abre. */
test('a negociação que ficou com o corretor anterior: a aba diz isso, sem link', async ({ page }) => {
	await montar(page, null, { unidade: 'Reserva do Vale · T2 · 704' })
	await entrarComoCorretor(page)
	await page.goto(`/dwhub/clientes/${CLIENTE}`)

	await page.getByRole('tab', { name: /Negociação/ }).click()
	await expect(
		page.getByText('A negociação de Reserva do Vale · T2 · 704 ficou com o corretor anterior deste cliente.'),
	).toBeVisible()
	await expect(page.getByText('ainda não tem negociação')).toHaveCount(0)
	await expect(page.getByRole('button', { name: 'Ver negociação cancelada' })).toHaveCount(0)
})
