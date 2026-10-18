import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * As mensagens do corretor que antes caíam no texto genérico (task 101, itens 5 e 10):
 *   - B08: a entrevista recusada com 422 `ENTREVISTA_SO_RENDA_INFORMAL` (A10);
 *   - B05: o Reagendar com 404 `VISITA_NAO_ENCONTRADA`.
 * Nos dois, a tela mostra o texto do código e relê a leitura, porque estava velha.
 *
 * A API é falsa (`page.route`), com um pega-tudo que responde 500 para o que o teste não previu.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

async function entrarComoCorretor(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

/* ---------------------------------------------------------------- B08 */

const NEGOCIACAO = '00000000-0000-4000-8000-00000000000a'
const PROCESSO = '00000000-0000-4000-8000-0000000000f1'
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

function leituraDaB08(comEntrevista: boolean) {
	const atual = PASSOS.indexOf('FINANCIAMENTO')
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: '00000000-0000-4000-8000-00000000000c',
			cliente: 'Ana Paula Santos',
			unidade: 'Reserva do Vale · T2 · 704',
			valor: '342000.00',
			situacao: 'FINANCIAMENTO',
			iniciadaEm: '2026-08-18T12:00:00.000Z',
		},
		etapa: 'FINANCIAMENTO',
		telefone: '83999994821',
		jornada: PASSOS.map((passo, i) => ({
			passo,
			estado: i < atual ? 'feito' : i === atual ? 'atual' : 'futuro',
			em: i <= atual ? '2026-09-20T12:00:00.000Z' : null,
			detalhe: null,
		})),
		unidade: { empreendimento: 'Reserva do Vale', bloco: 'T2', numero: '704' },
		financiamento: {
			processoId: PROCESSO,
			correspondente: 'Rodrigo Caldas',
			etapa: 'AGUARDANDO_ASSINATURA',
			parcelaEstimada: '1850.00',
			entrada: '34200.00',
			atualizadoEm: '2026-09-20T12:00:00.000Z',
			simulacao: null,
			inconformidade: null,
		},
		pendencia: null,
		documentacaoQueFalta: [],
		desistenciaAvisada: null,
		acoes: comEntrevista ? ['REGISTRAR_ENTREVISTA'] : [],
	}
}

test('B08: entrevista recusada com 422 mostra o texto da renda informal e relê a tela, que perde o botão', async ({
	page,
}) => {
	const api = { leituras: 0, posts: 0, comEntrevista: true }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === `/hub/corretor/negociacoes/${NEGOCIACAO}` && req.method() === 'GET') {
			api.leituras += 1
			return responder(route, 200, leituraDaB08(api.comEntrevista))
		}
		if (caminho === `/processos-caixa/${PROCESSO}/entrevista` && req.method() === 'POST') {
			api.posts += 1
			// o cliente deixou de ter renda informal: a releitura já não oferece a entrevista
			api.comEntrevista = false
			return responder(route, 422, { error: 'ENTREVISTA_SO_RENDA_INFORMAL' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	await entrarComoCorretor(page)
	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

	await page.getByRole('tab', { name: 'Financiamento' }).click()
	const botao = page.getByRole('button', { name: 'Entrevista da renda informal feita' })
	await expect(botao).toBeVisible()
	const leiturasAntes = api.leituras

	await botao.click()

	await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveText(
		'Este cliente não tem renda informal declarada, então o processo não pede entrevista. A tela foi atualizada.',
	)
	expect(api.posts).toBe(1)
	await expect.poll(() => api.leituras).toBeGreaterThan(leiturasAntes)
	await expect(botao).toHaveCount(0)
})

/* ---------------------------------------------------------------- B05 */

const INTERESSE = '00000000-0000-4000-8000-0000000000a1'
const VISITA = '00000000-0000-4000-8000-0000000000b1'
const HORA = 3_600_000

function leituraDaFila(comVisita: boolean) {
	const inicio = Date.now() + 2 * 24 * HORA
	return {
		novos: 0,
		empreendimentos: [{ id: '00000000-0000-4000-8000-0000000000e1', nome: 'Reserva do Vale' }],
		interesses: [
			{
				id: INTERESSE,
				clienteId: '00000000-0000-4000-8000-0000000000c1',
				cliente: 'Ana Paula Santos',
				unidade: 'Reserva do Vale · T2 · 411',
				unidadeId: '00000000-0000-4000-8000-0000000000d1',
				metragem: null,
				valor: null,
				desdeEm: new Date(Date.now() - 24 * HORA).toISOString(),
				estado: comVisita ? 'VISITA_AGENDADA' : 'CONTATO_REALIZADO',
				visita: comVisita
					? {
							id: VISITA,
							inicioEm: new Date(inicio).toISOString(),
							fimEm: new Date(inicio + HORA).toISOString(),
							local: 'Stand do Reserva do Vale',
						}
					: null,
			},
		],
	}
}

test('B05: reagendar uma visita que sumiu (404) mostra o texto da visita e relê a fila', async ({ page }) => {
	const api = { leituras: 0, patches: [] as unknown[], comVisita: true }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === '/hub/corretor/interesses' && req.method() === 'GET') {
			api.leituras += 1
			return responder(route, 200, leituraDaFila(api.comVisita))
		}
		if (caminho === `/visitas/${VISITA}` && req.method() === 'PATCH') {
			api.patches.push(req.postDataJSON())
			// a visita foi encerrada em outra tela: a releitura já não a traz
			api.comVisita = false
			return responder(route, 404, { error: 'VISITA_NAO_ENCONTRADA' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	await entrarComoCorretor(page)
	await page.goto('/dwhub/interesses')
	await expect(page.getByText('Ana Paula Santos')).toBeVisible()

	await page.getByRole('button', { name: 'Reagendar' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Visita de Ana Paula Santos' })
	await dialogo.getByRole('textbox', { name: 'Nova data' }).fill('05/09/2030')
	await dialogo.getByRole('textbox', { name: 'Nova hora' }).fill('15:00')
	await dialogo.getByLabel(/^Motivo/).fill('O cliente pediu outro horário')
	const leiturasAntes = api.leituras
	await dialogo.getByRole('button', { name: 'Salvar e avisar cliente' }).click()

	await expect(dialogo.getByRole('textbox', { name: /^Motivo/ })).toHaveAccessibleDescription(
		'Esta visita mudou em outra tela. A lista foi atualizada.',
	)
	expect(api.patches).toHaveLength(1)
	await expect.poll(() => api.leituras).toBeGreaterThan(leiturasAntes)
	// por trás do diálogo, a fila já é a nova: a linha ficou sem visita, então perdeu o "Reagendar"
	// (o "Agendar visita" da navbar existe com ou sem visita, e não prova a linha)
	await expect(page.getByRole('button', { name: 'Reagendar', exact: true })).toHaveCount(0)
})
