import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * As mensagens do corretor que antes caíam no texto genérico (task 101, itens 5 e 10):
 *   - B08: a entrevista recusada com 422 `ENTREVISTA_SO_RENDA_INFORMAL` (A10);
 *   - B05: o Reagendar com 404 `VISITA_NAO_ENCONTRADA`.
 * Nos dois, a tela mostra o texto do código e relê a leitura, porque estava velha. Os casos provam também a
 * B05 durante a releitura lenta de uma recusa: o diálogo da visita fica bloqueado (primário ocupado por aria,
 * sem `disabled` nativo, sem Voltar) e a releitura que volta não fecha o diálogo aberto depois.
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

/* ------------------------------------------------------------------------------------------------
 * Revisão interna da PR A (P2s): a recusa de linha velha na B05 (agendar e reagendar). Cada caso prova que o
 * diálogo fecha, o texto da lista atualizada fica na tela e nada é chamado com uma visita que não existe.
 * ---------------------------------------------------------------------------------------------- */

type EstadoDaFila = 'COM_LINHA_SEM_VISITA' | 'VAZIA' | 'COM_VISITA'

interface FilaFalsa {
	leituras: number
	/** Corpos de POST /visitas (agendar). */
	agendamentos: unknown[]
	patches: string[]
	/** Qualquer requisição a /visitas/undefined, em qualquer método. */
	paraUndefined: string[]
	fila: EstadoDaFila
}

function leituraDaFilaFalsa(estado: EstadoDaFila) {
	if (estado === 'VAZIA') return { ...leituraDaFila(false), interesses: [] }
	return leituraDaFila(estado === 'COM_VISITA')
}

async function montarFilaDeVisitas(
	page: Page,
	inicial: EstadoDaFila,
	recusa: { metodo: 'POST' | 'PATCH'; status: number; codigo: string; aposRecusa: EstadoDaFila },
) {
	const api: FilaFalsa = { leituras: 0, agendamentos: [], patches: [], paraUndefined: [], fila: inicial }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho.includes('/visitas/undefined')) api.paraUndefined.push(`${req.method()} ${caminho}`)
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === '/hub/corretor/interesses' && req.method() === 'GET') {
			api.leituras += 1
			return responder(route, 200, leituraDaFilaFalsa(api.fila))
		}
		if (recusa.metodo === 'POST' && caminho === '/visitas' && req.method() === 'POST') {
			api.agendamentos.push(req.postDataJSON())
			api.fila = recusa.aposRecusa
			return responder(route, recusa.status, { error: recusa.codigo })
		}
		if (recusa.metodo === 'PATCH' && caminho === `/visitas/${VISITA}` && req.method() === 'PATCH') {
			api.patches.push(caminho)
			api.fila = recusa.aposRecusa
			return responder(route, recusa.status, { error: recusa.codigo })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	return api
}

test('B05: agendar visita para um interesse que saiu da fila (404) fecha o diálogo e deixa o texto da lista atualizada na tela', async ({
	page,
}) => {
	const api = await montarFilaDeVisitas(page, 'COM_LINHA_SEM_VISITA', {
		metodo: 'POST',
		status: 404,
		codigo: 'INTERESSE_NAO_ENCONTRADO',
		aposRecusa: 'VAZIA',
	})
	await entrarComoCorretor(page)
	await page.goto('/dwhub/interesses')
	await expect(page.getByText('Ana Paula Santos')).toBeVisible()

	// o "Agendar visita" da navbar existe também: o da linha é o que está dentro dela
	await page.locator('.dwhub-linha-interesse').getByRole('button', { name: 'Agendar visita' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Agendar visita' })
	await dialogo.getByRole('textbox', { name: 'Data', exact: true }).fill('05/09/2030')
	await dialogo.getByRole('textbox', { name: 'Hora', exact: true }).fill('15:00')
	await dialogo.getByRole('button', { name: 'Agendar e avisar cliente' }).click()

	await expect.poll(() => api.agendamentos.length).toBe(1)
	await expect.poll(() => api.leituras).toBeGreaterThan(1)
	await expect(dialogo).toHaveCount(0)
	// fora do diálogo: o diálogo que sai de cena ainda mostra o texto por um instante, e o alerta da tela fica
	await expect(
		page
			.getByRole('alert')
			.filter({ hasText: 'Este interesse não está mais na sua lista. A lista foi atualizada.' }),
	).toBeVisible()
	await expect(page.getByText('Ana Paula Santos')).toHaveCount(0)
})

test('B05: reagendar uma visita que sumiu (404) e a linha voltou sem visita fecha o diálogo, mostra o texto e nunca chama /visitas/undefined', async ({
	page,
}) => {
	const api = await montarFilaDeVisitas(page, 'COM_VISITA', {
		metodo: 'PATCH',
		status: 404,
		codigo: 'VISITA_NAO_ENCONTRADA',
		aposRecusa: 'COM_LINHA_SEM_VISITA',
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
	const salvar = dialogo.getByRole('button', { name: 'Salvar e avisar cliente' })
	await salvar.click()

	await expect.poll(() => api.patches.length).toBe(1)
	// a releitura trouxe a linha sem visita: a linha perdeu o "Reagendar"
	await expect.poll(() => api.leituras).toBeGreaterThan(leiturasAntes)
	await expect(page.getByRole('button', { name: 'Reagendar', exact: true })).toHaveCount(0)
	// se o diálogo ainda estiver aberto, um novo toque no primário não pode ir a /visitas/undefined
	await salvar.click({ timeout: 1_000 }).catch(() => undefined)

	expect.soft(api.paraUndefined, 'nenhuma requisição a /visitas/undefined').toEqual([])
	await expect(dialogo).toHaveCount(0)
	await expect(
		page.getByRole('alert').filter({ hasText: 'Esta visita mudou em outra tela. A lista foi atualizada.' }),
	).toBeVisible()
})

/* ---------------------------------------------------------------- B08, formulário */

function leituraDaB08ComFormulario(formularioEm: string) {
	const base = leituraDaB08(false)
	return {
		...base,
		financiamento: {
			...base.financiamento,
			assinatura: {
				aceiteEm: '2026-09-18T12:00:00.000Z',
				formularioEm,
				formularioPor: 'Rodrigo Caldas',
				entrevistaEm: null,
				assinadoEm: null,
				pedeEntrevista: false,
			},
		},
		acoes: ['BAIXAR_FORMULARIO'],
	}
}

test('B08: o formulário sumiu (404 FORMULARIO_INEXISTENTE) e o botão sai; quando o correspondente libera outro e a tela relê, o botão volta', async ({
	page,
}) => {
	test.setTimeout(60_000)
	const api = { leituras: 0, downloads: 0, formularioEm: '2026-09-20T12:00:00.000Z' }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === `/hub/corretor/negociacoes/${NEGOCIACAO}` && req.method() === 'GET') {
			api.leituras += 1
			return responder(route, 200, leituraDaB08ComFormulario(api.formularioEm))
		}
		if (caminho === `/processos-caixa/${PROCESSO}/formulario/arquivo` && req.method() === 'POST') {
			api.downloads += 1
			return responder(route, 404, { error: 'FORMULARIO_INEXISTENTE' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	await entrarComoCorretor(page)
	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

	await page.getByRole('tab', { name: 'Financiamento' }).click()
	const botao = page.getByRole('button', { name: 'Baixar formulário para assinar' })
	await expect(botao).toBeVisible()

	await botao.click()
	await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible()
	await expect(botao).toHaveCount(0)
	expect(api.downloads).toBe(1)

	// o correspondente liberou outro formulário; a tela relê ao voltar o foco (no mínimo 5 s depois da última)
	api.formularioEm = '2026-09-25T12:00:00.000Z'
	const leiturasAntes = api.leituras
	await expect(async () => {
		await page.evaluate(() => window.dispatchEvent(new Event('focus')))
		await expect(botao).toBeVisible({ timeout: 1_000 })
	}, 'depois da releitura com outro formulário, o botão volta').toPass({ timeout: 20_000 })
	expect(api.leituras).toBeGreaterThan(leiturasAntes)
})

/* ---------------------------------------------------------------- B05, o diálogo da visita durante a releitura */

const INTERESSE_B = '00000000-0000-4000-8000-0000000000a2'
const dormirAte = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function filaComDuasLinhas() {
	const base = leituraDaFila(true)
	const [com] = base.interesses
	return {
		...base,
		interesses: [
			com,
			{
				...com,
				id: INTERESSE_B,
				clienteId: '00000000-0000-4000-8000-0000000000c2',
				cliente: 'Bruno Lima',
				unidade: 'Vista Norte · T1 · 1104',
				estado: 'CONTATO_REALIZADO',
				visita: null,
			},
		],
	}
}

test('B05: reagendar recusado com 409 e releitura lenta: o diálogo fica bloqueado (sem Voltar, sem `disabled` nativo) e nenhum fechar atrasado fecha o diálogo seguinte', async ({
	page,
}) => {
	const api = { patches: 0, leituras: 0, leituraLentaRespondida: false }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === '/hub/corretor/interesses' && req.method() === 'GET') {
			api.leituras += 1
			const corpo = filaComDuasLinhas()
			if (api.patches > 0) {
				await dormirAte(2_500)
				api.leituraLentaRespondida = true
			}
			return responder(route, 200, corpo)
		}
		if (caminho === `/visitas/${VISITA}` && req.method() === 'PATCH') {
			api.patches += 1
			return responder(route, 409, { error: 'TRANSICAO_DE_VISITA_INVALIDA' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	await entrarComoCorretor(page)
	await page.goto('/dwhub/interesses')
	await expect(page.getByText('Bruno Lima')).toBeVisible()

	await page.getByRole('button', { name: 'Reagendar' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Visita de Ana Paula Santos' })
	await dialogo.getByRole('textbox', { name: 'Nova data' }).fill('05/09/2030')
	await dialogo.getByRole('textbox', { name: 'Nova hora' }).fill('15:00')
	await dialogo.getByLabel(/^Motivo/).fill('O cliente pediu outro horário')
	const primario = dialogo.locator('footer button').last()
	await primario.click()
	await expect.poll(() => api.patches).toBe(1)

	// salvando: o primário anuncia ocupado sem o `disabled` nativo (que tira o foco de quem está no teclado).
	// Leituras instantâneas, sem repetir: a releitura lenta é a janela, e uma espera de 5 s a gastaria.
	expect.soft(await primario.getAttribute('disabled'), 'sem `disabled` nativo enquanto salva').toBeNull()
	expect.soft(await primario.getAttribute('aria-busy'), 'ocupado, anunciado por aria').toBe('true')

	// o "Voltar" do diálogo não está disponível enquanto a releitura não volta
	const voltar = dialogo.getByRole('button', { name: 'Voltar' })
	const voltarBloqueado =
		(await voltar.count()) === 0 ||
		(await voltar.isDisabled()) ||
		(await voltar.getAttribute('aria-disabled')) === 'true'
	expect.soft(voltarBloqueado, 'o Voltar fica bloqueado durante a releitura').toBe(true)

	// se mesmo assim deu para voltar, abre o diálogo de outra linha e espera a releitura atrasada voltar
	await voltar.click({ timeout: 1_000 }).catch(() => undefined)
	await page
		.locator('.dwhub-linha-interesse')
		.filter({ hasText: 'Bruno Lima' })
		.getByRole('button', { name: 'Agendar visita' })
		.click({ timeout: 1_000 })
		.catch(() => undefined)
	const novo = page.getByRole('dialog', { name: 'Agendar visita' })
	const abriuOutro = (await novo.count()) > 0
	await expect.poll(() => api.leituraLentaRespondida).toBe(true)
	// o texto da recusa só entra depois que a releitura voltou e o fechar atrasado rodou
	await expect(
		page.getByRole('alert').filter({ hasText: 'Esta visita mudou em outra tela. A lista foi atualizada.' }),
	).toBeVisible()
	if (abriuOutro)
		await expect(novo, 'o fechar atrasado do diálogo velho não fecha o novo').toBeVisible({
			timeout: 1_500,
		})
	expect.soft(abriuOutro, 'não deveria ser possível abrir outro diálogo durante a releitura').toBe(false)
})
