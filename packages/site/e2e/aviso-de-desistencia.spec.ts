import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B08 · Avisar o Gerente que o cliente quer desistir (task 44, item 1). Antes, o diálogo fechava calado e
 * a B08 seguia igual: um segundo clique mandava outra notificação sem ninguém saber. Agora o envio
 * avisa, e a B08 relida diz que já avisou, com o botão "Avisar de novo".
 *
 * A API é falsa: o `POST` grava o aviso, e a leitura seguinte o devolve como `desistenciaAvisada`, como
 * a leitura da B08 faria pela trilha.
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '00000000-0000-4000-8000-00000000000a'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const PASSOS = [
	'INTERESSE_RECEBIDO',
	'CONTATO_REALIZADO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
	'NEGOCIACAO_INICIADA',
	'FINANCIAMENTO',
	'CONTRATO_ASSINADO',
	'IMOVEL_ENTREGUE',
]

function leituraDaB08(desistenciaAvisada: unknown) {
	const atual = PASSOS.indexOf('CONTRATO_ASSINADO')
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: '00000000-0000-4000-8000-00000000000c',
			cliente: 'Ana Paula Santos',
			unidade: 'Reserva do Vale · T2 · 704',
			valor: '342000.00',
			situacao: 'CONTRATO_ASSINADO',
			iniciadaEm: '2026-08-18T12:00:00.000Z',
		},
		etapa: 'CONTRATO_ASSINADO',
		telefone: '83999994821',
		jornada: PASSOS.map((passo, i) => ({
			passo,
			estado: i < atual ? 'feito' : i === atual ? 'atual' : 'futuro',
			em: i <= atual ? '2026-09-20T12:00:00.000Z' : null,
			detalhe: null,
		})),
		unidade: { empreendimento: 'Reserva do Vale', bloco: 'T2', numero: '704' },
		financiamento: null,
		pendencia: null,
		documentacaoQueFalta: [],
		desistenciaAvisada,
	}
}

async function montar(page: Page) {
	const api = { avisos: [] as unknown[] }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === `/hub/corretor/negociacoes/${NEGOCIACAO}`)
			return responder(
				route,
				200,
				leituraDaB08(
					api.avisos.length
						? { em: '2026-09-29T13:05:00.000Z', por: 'Marcos Silva', peloLeitor: true }
						: null,
				),
			)
		if (caminho === `/negociacoes/${NEGOCIACAO}/aviso-de-desistencia` && req.method() === 'POST') {
			api.avisos.push(req.postDataJSON())
			return responder(route, 201, {})
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	return api
}

async function entrarComoCorretor(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test('avisar a desistência confirma o envio, e a B08 relida diz que já avisou', async ({ page }) => {
	const api = await montar(page)
	await entrarComoCorretor(page)
	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

	await page.getByRole('button', { name: 'Avisar o Gerente que o cliente quer desistir' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Avisar o Gerente que o cliente quer desistir' })
	await dialogo.getByLabel(/Motivo/).fill('A parcela apertou')
	await dialogo.getByRole('button', { name: 'Avisar o Gerente' }).click()

	await expect(dialogo).toHaveCount(0)
	expect(api.avisos).toEqual([{ motivo: 'A parcela apertou' }])
	await expect(page.locator('.dwhub-aviso-flutuante')).toHaveText(
		'Aviso enviado. O Gerente decide o cancelamento.',
	)
	await expect(
		page.getByRole('note').filter({ hasText: 'Você avisou o Gerente em 29/09 às 10:05.' }),
	).toBeVisible()

	// o reaviso segue possível (decisão 7a), e o diálogo diz o que ele faz
	await page.getByRole('button', { name: 'Avisar de novo' }).click()
	await expect(dialogo).toContainText(
		'O Gerente já foi avisado em 29/09. Um novo aviso manda outra notificação a ele.',
	)
})
