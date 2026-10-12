import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 35 · "Manter venda" (decisão do Gerente em 12/10). Na A06, com o aviso de desistência pendente, o
 * Gerente vê o aviso e o "Manter venda" ao lado do "Cancelar negociação"; o diálogo pede o que foi
 * combinado e, mantida a venda, a A06 relida não tem mais o aviso nem o botão, e a A01 não lista mais a
 * negociação. `packages/api` não roda aqui: a API é falsa. As regras do lado dela (etapa, aviso pendente,
 * papel, notificação ao corretor) estão nos testes dela.
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '00000000-0000-4000-8000-000000000035'

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

interface Api {
	mantidas: unknown[]
	/** O código com que o `POST` recusa; sem ele, aceita. */
	recusa?: string
}

const AVISO = {
	motivo: 'as parcelas não cabem mais no orçamento',
	corretor: 'Marina Souza',
	avisadoEm: '2026-09-22T15:00:00.000Z',
}

async function entrarComoGerente(page: Page, api: Api) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		const pendente = api.mantidas.length === 0
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (/^\/hub\/(dono|gerente)\/visao-geral$/.test(caminho))
			return responder(route, 200, {
				equipe: { corretoresAtivos: 1, correspondentesAtivos: 1, convitesPendentes: 0 },
				liberacoes: [],
				desistencias: pendente
					? [
							{
								negociacaoId: NEGOCIACAO,
								cliente: 'Carlos Henrique Lima',
								corretor: AVISO.corretor,
								motivo: AVISO.motivo,
								avisadaEm: AVISO.avisadoEm,
							},
						]
					: [],
				pedidosDoTitular: [],
			})
		if (caminho === `/hub/admin/negociacoes/${NEGOCIACAO}`)
			return responder(route, 200, {
				negociacao: {
					id: NEGOCIACAO,
					cliente: 'Carlos Henrique Lima',
					unidade: 'Vista Norte · T1 · 302',
					corretor: AVISO.corretor,
					valor: '289000.00',
					situacao: 'CONTRATO_ASSINADO',
					iniciadaEm: '2026-08-18T12:00:00.000Z',
				},
				jornada: [],
				unidade: {
					empreendimentoId: 'e1',
					empreendimento: 'Vista Norte',
					bloco: 'T1',
					numero: '302',
					andar: 3,
					quartos: 2,
					metragem: '61.00',
					desdeEm: '2026-08-18T12:00:00.000Z',
				},
				avisoDeDesistencia: pendente ? AVISO : null,
			})
		if (caminho === `/negociacoes/${NEGOCIACAO}/manter-venda` && req.method() === 'POST') {
			if (api.recusa) return responder(route, 409, { error: api.recusa })
			api.mantidas.push(req.postDataJSON())
			return responder(route, 200, { negociacaoId: NEGOCIACAO })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
}

test('o Gerente mantém a venda: o aviso e o botão saem da A06, e a linha sai da A01', async ({ page }) => {
	const api: Api = { mantidas: [] }
	await entrarComoGerente(page, api)
	await expect(page.getByText('Carlos Henrique Lima').first()).toBeVisible({ timeout: 30_000 })

	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
	await expect(
		page.getByText(
			'Marina Souza avisou em 22/09 que o cliente quer desistir: as parcelas não cabem mais no orçamento.',
		),
	).toBeVisible({ timeout: 30_000 })
	await page.getByRole('button', { name: 'Manter venda' }).click()

	const dialogo = page.getByRole('dialog', { name: 'Manter a venda' })
	await expect(dialogo).toBeVisible()
	const confirmar = dialogo.getByRole('button', { name: 'Manter venda' })
	await expect(confirmar).toBeDisabled()
	await dialogo.getByLabel('O que foi combinado').fill('  Renegociamos a entrada.  ')
	await confirmar.click()

	await expect(dialogo).toHaveCount(0)
	expect(api.mantidas).toEqual([{ motivo: 'Renegociamos a entrada.' }])
	await expect(page.getByText('Venda mantida. O corretor foi avisado.')).toBeVisible()
	await expect(page.getByRole('button', { name: 'Manter venda' })).toHaveCount(0)
	await expect(page.getByText(/avisou em 22\/09 que o cliente quer desistir/)).toHaveCount(0)
	await expect(page.getByRole('button', { name: 'Cancelar negociação' })).toBeVisible()

	await page.goto('/dwhub')
	await expect(page.getByText('Avisos de desistência')).toBeVisible({ timeout: 30_000 })
	await expect(page.getByText('Carlos Henrique Lima')).toHaveCount(0)
})

test('aviso já tratado por outro Gerente: a mensagem diz isso, e o diálogo fica', async ({ page }) => {
	const api: Api = { mantidas: [], recusa: 'SEM_AVISO_DE_DESISTENCIA' }
	await entrarComoGerente(page, api)
	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
	await page.getByRole('button', { name: 'Manter venda' }).click({ timeout: 30_000 })
	const dialogo = page.getByRole('dialog', { name: 'Manter a venda' })
	await dialogo.getByLabel('O que foi combinado').fill('Renegociamos a entrada.')
	await dialogo.getByRole('button', { name: 'Manter venda' }).click()

	await expect(dialogo.getByText('O aviso já foi tratado. Recarregue a página.')).toBeVisible()
})
