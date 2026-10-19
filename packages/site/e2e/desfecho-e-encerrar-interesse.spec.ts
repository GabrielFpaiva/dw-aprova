import { expect, type Locator, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B05 · Interesses do corretor: o desfecho da visita e o encerrar interesse (task 101, itens 1 e 2). Os casos
 * provam: o desfecho (compareceu ou não) e o encerramento mandam o POST certo e atualizam a fila; a recusa 409
 * fecha o diálogo, relê a fila e mostra o texto; a linha só oferece o desfecho depois que a visita começou e só
 * oferece Encerrar sem visita viva; o segundo toque durante a releitura não manda a ação de novo; e a recusa
 * terminal (409 ou 404) fecha o diálogo sem como tocar de novo.
 *
 * A API é falsa (`page.route`): a fila é um estado em memória que as ações mudam, como a leitura real faria,
 * e um pega-tudo responde 500 para qualquer rota que o teste não previu.
 */

const API = 'http://localhost:3101'
const INTERESSE = '00000000-0000-4000-8000-0000000000a1'
const VISITA = '00000000-0000-4000-8000-0000000000b1'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const HORA = 3_600_000

interface Visita {
	id: string
	inicioEm: string
	fimEm: string
	local: string
}

interface Fila {
	interesses: { estado: string; visita: Visita | null }[]
}

function visitaEm(deslocamentoMs: number): Visita {
	const inicio = Date.now() + deslocamentoMs
	return {
		id: VISITA,
		inicioEm: new Date(inicio).toISOString(),
		fimEm: new Date(inicio + HORA).toISOString(),
		local: 'Stand do Reserva do Vale',
	}
}

function leituraDaFila(fila: Fila) {
	return {
		novos: 0,
		empreendimentos: [{ id: '00000000-0000-4000-8000-0000000000e1', nome: 'Reserva do Vale' }],
		interesses: fila.interesses.map(i => ({
			id: INTERESSE,
			clienteId: '00000000-0000-4000-8000-0000000000c1',
			cliente: 'Ana Paula Santos',
			unidade: 'Reserva do Vale · T2 · 411',
			unidadeId: '00000000-0000-4000-8000-0000000000d1',
			metragem: null,
			valor: null,
			desdeEm: new Date(Date.now() - 24 * HORA).toISOString(),
			estado: i.estado,
			visita: i.visita,
		})),
	}
}

interface Falsa {
	leituras: number
	posts: { caminho: string; corpo: unknown }[]
	fila: Fila
	/** Se definido, o POST do caminho (`desfecho` ou `encerrar`) responde 409 com este código. */
	recusa: { sufixo: string; codigo: string } | null
	/** O que a fila vira depois da recusa (a releitura mostra a verdade do servidor). */
	aposRecusa: Fila | null
	/** Se verdadeiro, a releitura da fila depois da recusa responde 500. */
	releituraFalha: boolean
}

async function montar(page: Page, fila: Fila): Promise<Falsa> {
	const api: Falsa = { leituras: 0, posts: [], fila, recusa: null, aposRecusa: null, releituraFalha: false }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === '/hub/corretor/interesses' && req.method() === 'GET') {
			api.leituras += 1
			if (api.releituraFalha && api.posts.length > 0) return responder(route, 500, { error: 'ERRO_INTERNO' })
			return responder(route, 200, leituraDaFila(api.fila))
		}
		if (caminho === '/visitas' && req.method() === 'POST') {
			api.posts.push({ caminho, corpo: req.postDataJSON() })
			api.fila = { interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(24 * HORA) }] }
			return responder(route, 200, { id: VISITA })
		}
		const desfecho = caminho === `/visitas/${VISITA}/desfecho`
		const encerrar = caminho === `/interesses/${INTERESSE}/encerrar`
		if ((desfecho || encerrar) && req.method() === 'POST') {
			api.posts.push({ caminho, corpo: req.postDataJSON() })
			if (api.recusa && caminho.endsWith(api.recusa.sufixo)) {
				if (api.aposRecusa) api.fila = api.aposRecusa
				return responder(route, 409, { error: api.recusa.codigo })
			}
			// feito: o desfecho tira a visita viva; o encerrar tira o interesse da fila
			api.fila = desfecho
				? { interesses: api.fila.interesses.map(i => ({ ...i, visita: null })) }
				: { interesses: [] }
			return responder(route, 200, {})
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	return api
}

/** Só teclado: Tab até o controle ficar com o foco (o limite evita laço infinito se ele não for alcançável). */
async function tabAte(page: Page, alvo: Locator) {
	for (let i = 0; i < 80; i++) {
		if (await alvo.evaluate(el => el === document.activeElement).catch(() => false)) return
		await page.keyboard.press('Tab')
	}
	throw new Error('o Tab não chegou ao controle')
}

async function entrarEIrParaInteresses(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/interesses')
	await expect(page.getByText('Ana Paula Santos')).toBeVisible()
}

test('visita que já começou: registrar que o cliente compareceu manda o desfecho e a linha volta a "Agendar visita"', async ({
	page,
}) => {
	const api = await montar(page, {
		interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(-2 * HORA) }],
	})
	await entrarEIrParaInteresses(page)

	await expect(page.getByRole('button', { name: 'Registrar desfecho' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Reagendar' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Cancelar' })).toHaveCount(0)

	await page.getByRole('button', { name: 'Registrar desfecho' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Como foi a visita?' })
	await expect(dialogo).toBeVisible()
	// sem escolher, o primário fica desligado
	await expect(dialogo.getByRole('button', { name: 'Registrar', exact: true })).toBeDisabled()

	await dialogo.getByText('O cliente compareceu', { exact: true }).click()
	await expect(dialogo.getByLabel('O cliente compareceu')).toBeChecked()
	await dialogo.getByRole('button', { name: 'Registrar', exact: true }).click()

	await expect(dialogo).toHaveCount(0)
	expect(api.posts).toEqual([{ caminho: `/visitas/${VISITA}/desfecho`, corpo: { compareceu: true } }])
	await expect(page.getByText('Desfecho registrado.')).toBeVisible()
	await expect(page.getByRole('button', { name: 'Agendar visita' }).first()).toBeVisible()
	await expect(page.getByRole('button', { name: 'Registrar desfecho' })).toHaveCount(0)
})

test('desfecho recusado com 409: o diálogo fecha, a fila é relida e o texto aparece na tela', async ({
	page,
}) => {
	const api = await montar(page, {
		interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(-2 * HORA) }],
	})
	api.recusa = { sufixo: '/desfecho', codigo: 'TRANSICAO_DE_VISITA_INVALIDA' }
	api.aposRecusa = { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] }
	await entrarEIrParaInteresses(page)
	const leiturasAntes = api.leituras

	await page.getByRole('button', { name: 'Registrar desfecho' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Como foi a visita?' })
	await dialogo.getByText('O cliente não compareceu', { exact: true }).click()
	await dialogo.getByRole('button', { name: 'Registrar', exact: true }).click()

	// a recusa é terminal: o diálogo fecha e o texto fica sobre a fila relida
	await expect(dialogo).toHaveCount(0)
	await expect(
		page
			.getByRole('alert')
			.filter({ hasText: 'Esta visita ainda não começou ou já foi encerrada. A lista foi atualizada.' }),
	).toBeVisible()
	expect(api.posts).toEqual([{ caminho: `/visitas/${VISITA}/desfecho`, corpo: { compareceu: false } }])
	await expect.poll(() => api.leituras).toBeGreaterThan(leiturasAntes)
	await expect(page.getByRole('button', { name: 'Registrar desfecho' })).toHaveCount(0)
})

test('interesse sem visita: Encerrar pede confirmação, encerra e a linha sai da fila', async ({ page }) => {
	const api = await montar(page, { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] })
	await entrarEIrParaInteresses(page)

	await page.getByRole('button', { name: 'Encerrar', exact: true }).click()
	const dialogo = page.getByRole('dialog', { name: 'Encerrar interesse' })
	await expect(dialogo).toContainText('Ana Paula Santos')
	await expect(dialogo).toContainText('O interesse sai da fila como Não selecionado e não volta.')
	// pedir e voltar não encerra nada
	await dialogo.getByRole('button', { name: 'Voltar' }).click()
	await expect(dialogo).toHaveCount(0)
	expect(api.posts).toEqual([])

	await page.getByRole('button', { name: 'Encerrar', exact: true }).click()
	await dialogo.getByRole('button', { name: 'Encerrar interesse' }).click()

	await expect(dialogo).toHaveCount(0)
	expect(api.posts).toEqual([{ caminho: `/interesses/${INTERESSE}/encerrar`, corpo: null }])
	await expect(page.getByText('Interesse encerrado.')).toBeVisible()
	await expect(page.getByText('Ana Paula Santos')).toHaveCount(0)
	await expect(page.getByText('Nenhum interesse recebido agora.')).toBeVisible()
})

test('encerrar recusado com 409: o diálogo fecha, a fila é relida e o texto aparece', async ({ page }) => {
	const api = await montar(page, { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] })
	api.recusa = { sufixo: '/encerrar', codigo: 'TRANSICAO_DE_INTERESSE_INVALIDA' }
	api.aposRecusa = { interesses: [] }
	await entrarEIrParaInteresses(page)
	const leiturasAntes = api.leituras

	await page.getByRole('button', { name: 'Encerrar', exact: true }).click()
	const dialogo = page.getByRole('dialog', { name: 'Encerrar interesse' })
	await dialogo.getByRole('button', { name: 'Encerrar interesse' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText('Este interesse já foi encerrado. A lista foi atualizada.')).toBeVisible()
	expect(api.leituras).toBeGreaterThan(leiturasAntes)
	await expect(page.getByText('Ana Paula Santos')).toHaveCount(0)
})

test('encerrar recusado com 409 e releitura que falha (500): o texto não diz que a lista foi atualizada e manda atualizar a página', async ({
	page,
}) => {
	const api = await montar(page, { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] })
	api.recusa = { sufixo: '/encerrar', codigo: 'TRANSICAO_DE_INTERESSE_INVALIDA' }
	api.releituraFalha = true
	await entrarEIrParaInteresses(page)
	const leiturasAntes = api.leituras

	await page.getByRole('button', { name: 'Encerrar', exact: true }).click()
	const dialogo = page.getByRole('dialog', { name: 'Encerrar interesse' })
	await dialogo.getByRole('button', { name: 'Encerrar interesse' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect.poll(() => api.leituras).toBeGreaterThan(leiturasAntes)
	await expect(page.getByText('Este interesse já foi encerrado.')).toBeVisible()
	await expect(page.getByText('A lista foi atualizada')).toHaveCount(0)
	await expect(page.getByText('Atualize a página para ver a situação de agora.')).toBeVisible()
})

test('interesse com visita viva no futuro: a linha não oferece Encerrar', async ({ page }) => {
	await montar(page, {
		interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(2 * 24 * HORA) }],
	})
	await entrarEIrParaInteresses(page)

	await expect(page.getByRole('button', { name: 'Reagendar' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Cancelar' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Encerrar', exact: true })).toHaveCount(0)
	await expect(page.getByRole('button', { name: 'Registrar desfecho' })).toHaveCount(0)
})

/**
 * Review do Codex na #276: a B05 não relê sozinha e o relógio da linha nascia no render. Aberta antes da
 * visita e deixada aberta, seguia oferecendo Cancelar depois do início, no lugar de Registrar desfecho, e a
 * API ainda aceita o cancelamento. A linha troca na hora em que a visita começa, sem releitura nem clique.
 */
test('a visita que começa com a B05 aberta troca Cancelar por Registrar desfecho, sem F5 nem clique', async ({
	page,
}) => {
	await page.clock.install()
	const api = await montar(page, {
		interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(2 * 24 * HORA) }],
	})
	await entrarEIrParaInteresses(page)

	// a visita começa daqui a 15 s: a página já está compilada, então a recarga chega antes disso
	api.fila = { interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(15_000) }] }
	await page.reload()
	await expect(page.getByRole('button', { name: 'Cancelar' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Registrar desfecho' })).toHaveCount(0)
	const leiturasAntes = api.leituras

	await page.clock.fastForward(16_000)

	await expect(page.getByRole('button', { name: 'Registrar desfecho' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Reagendar' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Cancelar' })).toHaveCount(0)
	// quem trocou a linha foi o relógio da tela, não uma releitura
	expect(api.leituras).toBe(leiturasAntes)
})

/* ------------------------------------------------------------------------------------------------
 * Revisão interna da PR A (P2s): o duplo toque durante a releitura e a recusa terminal. Cada caso prova
 * que a ação sai uma vez só, que erro e aviso verde não aparecem juntos e que, recusada a linha velha, o
 * diálogo fecha e o texto fica sobre a lista relida.
 * ---------------------------------------------------------------------------------------------- */

const dormir = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

interface FalsaComAtraso {
	leituras: number
	posts: { caminho: string; corpo: unknown }[]
	fila: Fila
}

/**
 * Uma API falsa que atrasa a releitura que vem DEPOIS do primeiro POST, e que recusa com 409 um segundo
 * POST do mesmo pedido (a API real já não aceita o desfecho nem o encerramento duas vezes).
 */
async function montarComReleituraLenta(
	page: Page,
	fila: Fila,
	atrasoMs: number,
	codigoDaSegunda: string,
): Promise<FalsaComAtraso> {
	const api: FalsaComAtraso = { leituras: 0, posts: [], fila }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === '/hub/corretor/interesses' && req.method() === 'GET') {
			api.leituras += 1
			const corpo = leituraDaFila(api.fila)
			if (api.posts.length > 0) await dormir(atrasoMs)
			return responder(route, 200, corpo)
		}
		const desfecho = caminho === `/visitas/${VISITA}/desfecho`
		const encerrar = caminho === `/interesses/${INTERESSE}/encerrar`
		if ((desfecho || encerrar) && req.method() === 'POST') {
			api.posts.push({ caminho, corpo: req.postDataJSON() })
			if (api.posts.length > 1) return responder(route, 409, { error: codigoDaSegunda })
			api.fila = desfecho
				? { interesses: api.fila.interesses.map(i => ({ ...i, visita: null })) }
				: { interesses: [] }
			return responder(route, 200, {})
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	return api
}

/** O segundo toque no primário, durante a releitura: se a tela o impede (desliga ou fecha), o clique não sai. */
async function tocarDeNovo(botao: ReturnType<Page['getByRole']>) {
	await botao.click({ force: true, timeout: 1_000 }).catch(() => undefined)
}

const ALERTAS_COM_TEXTO = (page: Page) => page.getByRole('alert').filter({ hasText: /\S/ })

test('duplo toque no Registrar durante a releitura: só um POST do desfecho, e erro vermelho e aviso verde não aparecem juntos', async ({
	page,
}) => {
	const api = await montarComReleituraLenta(
		page,
		{ interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(-2 * HORA) }] },
		800,
		'TRANSICAO_DE_VISITA_INVALIDA',
	)
	await entrarEIrParaInteresses(page)

	await page.getByRole('button', { name: 'Registrar desfecho' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Como foi a visita?' })
	await dialogo.getByText('O cliente compareceu', { exact: true }).click()
	const primario = dialogo.getByRole('button', { name: 'Registrar', exact: true })
	await primario.click()
	await expect.poll(() => api.posts.length).toBe(1)
	await tocarDeNovo(primario)

	await expect(page.getByText('Desfecho registrado.')).toBeVisible()
	expect.soft(api.posts, 'o segundo toque não pode mandar o desfecho de novo').toHaveLength(1)
	await expect.soft(ALERTAS_COM_TEXTO(page), 'sem texto de erro junto do aviso verde').toHaveCount(0)
	await expect(dialogo).toHaveCount(0)
})

test('duplo toque no Encerrar interesse durante a releitura: só um POST do encerramento, e erro vermelho e aviso verde não aparecem juntos', async ({
	page,
}) => {
	const api = await montarComReleituraLenta(
		page,
		{ interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] },
		800,
		'TRANSICAO_DE_INTERESSE_INVALIDA',
	)
	await entrarEIrParaInteresses(page)

	await page.getByRole('button', { name: 'Encerrar', exact: true }).click()
	const dialogo = page.getByRole('dialog', { name: 'Encerrar interesse' })
	const primario = dialogo.getByRole('button', { name: 'Encerrar interesse' })
	await primario.click()
	await expect.poll(() => api.posts.length).toBe(1)
	await tocarDeNovo(primario)

	await expect(page.getByText('Interesse encerrado.')).toBeVisible()
	expect.soft(api.posts, 'o segundo toque não pode encerrar de novo').toHaveLength(1)
	await expect.soft(ALERTAS_COM_TEXTO(page), 'sem texto de erro junto do aviso verde').toHaveCount(0)
	await expect(dialogo).toHaveCount(0)
})

const RECUSAS_TERMINAIS_DO_DESFECHO = [
	{
		status: 409,
		codigo: 'TRANSICAO_DE_VISITA_INVALIDA',
		texto: 'Esta visita ainda não começou ou já foi encerrada. A lista foi atualizada.',
	},
	{
		status: 404,
		codigo: 'VISITA_NAO_ENCONTRADA',
		texto: 'Esta visita mudou em outra tela. A lista foi atualizada.',
	},
]

for (const recusa of RECUSAS_TERMINAIS_DO_DESFECHO) {
	test(`desfecho recusado com ${recusa.status} ${recusa.codigo}: o diálogo fecha, a fila é relida e o texto aparece fora do diálogo, sem como tocar de novo`, async ({
		page,
	}) => {
		let leituras = 0
		const posts: string[] = []
		let fila: Fila = { interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(-2 * HORA) }] }
		await page.route(`${API}/**`, async route => {
			const req = route.request()
			if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
			const caminho = new URL(req.url()).pathname
			if (caminho === '/equipe/me')
				return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
			if (caminho === '/hub/corretor/interesses' && req.method() === 'GET') {
				leituras += 1
				return responder(route, 200, leituraDaFila(fila))
			}
			if (caminho === `/visitas/${VISITA}/desfecho` && req.method() === 'POST') {
				posts.push(caminho)
				// a visita mudou em outra tela: a releitura mostra o interesse sem visita viva
				fila = { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] }
				return responder(route, recusa.status, { error: recusa.codigo })
			}
			return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
		})
		await entrarEIrParaInteresses(page)
		const leiturasAntes = leituras

		await page.getByRole('button', { name: 'Registrar desfecho' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Como foi a visita?' })
		await dialogo.getByText('O cliente compareceu', { exact: true }).click()
		const primario = dialogo.getByRole('button', { name: 'Registrar', exact: true })
		await primario.click()

		// o diálogo fecha: a recusa é terminal, não há o que tentar de novo com a mesma visita
		await expect(dialogo).toHaveCount(0)
		await expect(page.getByRole('alert').filter({ hasText: recusa.texto })).toBeVisible()
		await expect.poll(() => leituras).toBeGreaterThan(leiturasAntes)
		await expect(page.getByRole('button', { name: 'Registrar desfecho' })).toHaveCount(0)
		await tocarDeNovo(primario)
		expect(posts).toHaveLength(1)
	})
}

/* ------------------------------------------------------------------------------------------------
 * Revisão da PR B (P2s): foco depois de fechar, releitura que falha depois do sucesso e falha depois do commit.
 * ---------------------------------------------------------------------------------------------- */

const painelDosInteresses = (page: Page) => page.getByRole('region', { name: 'Interesses recebidos' })

test('só com o teclado: fechar o diálogo do Encerrar interesse deixa o foco na fila, não no body', async ({
	page,
}) => {
	await montar(page, { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] })
	await entrarEIrParaInteresses(page)

	await tabAte(page, page.getByRole('button', { name: 'Encerrar', exact: true }))
	await page.keyboard.press('Enter')
	const dialogo = page.getByRole('dialog', { name: 'Encerrar interesse' })
	await expect(dialogo).toBeVisible()
	await tabAte(page, dialogo.getByRole('button', { name: 'Encerrar interesse' }))
	await page.keyboard.press('Enter')

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText('Interesse encerrado.')).toBeVisible()
	await expect
		.poll(() => page.evaluate(() => document.activeElement !== document.body), {
			message: 'o foco não pode cair no body depois de fechar',
		})
		.toBe(true)
	expect(await painelDosInteresses(page).evaluate(el => el.contains(document.activeElement))).toBe(true)
})

test('só com o teclado: agendar a visita deixa o foco na fila, não no seletor do topo', async ({ page }) => {
	await montar(page, { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] })
	await entrarEIrParaInteresses(page)

	const linha = page.locator('.dwhub-linha-interesse')
	await tabAte(page, linha.getByRole('button', { name: 'Agendar visita' }))
	await page.keyboard.press('Enter')
	const dialogo = page.getByRole('dialog', { name: 'Agendar visita' })
	await expect(dialogo).toBeVisible()
	await dialogo.getByRole('textbox', { name: 'Data', exact: true }).fill('05/09/2030')
	await dialogo.getByRole('textbox', { name: 'Hora', exact: true }).fill('15:00')
	await tabAte(page, dialogo.getByRole('button', { name: 'Agendar e avisar cliente' }))
	await page.keyboard.press('Enter')

	await expect(dialogo).toHaveCount(0)
	await expect(linha.getByRole('button', { name: 'Reagendar' })).toBeVisible()
	await expect
		.poll(() => page.evaluate(() => document.activeElement !== document.body), {
			message: 'o foco não pode cair no body depois de fechar',
		})
		.toBe(true)
	expect(await painelDosInteresses(page).evaluate(el => el.contains(document.activeElement))).toBe(true)
})

test('só com o teclado: fechar o diálogo do desfecho deixa o foco na fila, não no body', async ({ page }) => {
	await montar(page, { interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(-2 * HORA) }] })
	await entrarEIrParaInteresses(page)

	await tabAte(page, page.getByRole('button', { name: 'Registrar desfecho' }))
	await page.keyboard.press('Enter')
	const dialogo = page.getByRole('dialog', { name: 'Como foi a visita?' })
	await expect(dialogo).toBeVisible()
	await dialogo.getByText('O cliente compareceu', { exact: true }).click()
	await tabAte(page, dialogo.getByRole('button', { name: 'Registrar', exact: true }))
	await page.keyboard.press('Enter')

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText('Desfecho registrado.')).toBeVisible()
	await expect
		.poll(() => page.evaluate(() => document.activeElement !== document.body), {
			message: 'o foco não pode cair no body depois de fechar',
		})
		.toBe(true)
	expect(await painelDosInteresses(page).evaluate(el => el.contains(document.activeElement))).toBe(true)
})

test('encerrou (POST 200) mas a releitura da fila falha: avisa para atualizar a página, não só "Interesse encerrado."', async ({
	page,
}) => {
	const api = await montar(page, { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] })
	api.releituraFalha = true
	await entrarEIrParaInteresses(page)

	await page.getByRole('button', { name: 'Encerrar', exact: true }).click()
	const dialogo = page.getByRole('dialog', { name: 'Encerrar interesse' })
	await dialogo.getByRole('button', { name: 'Encerrar interesse' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText(/Atualize a página/)).toBeVisible()
})

test('desfecho registrado (POST 200) mas a releitura da fila falha: avisa para atualizar a página', async ({
	page,
}) => {
	const api = await montar(page, {
		interesses: [{ estado: 'VISITA_AGENDADA', visita: visitaEm(-2 * HORA) }],
	})
	api.releituraFalha = true
	await entrarEIrParaInteresses(page)

	await page.getByRole('button', { name: 'Registrar desfecho' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Como foi a visita?' })
	await dialogo.getByText('O cliente compareceu', { exact: true }).click()
	await dialogo.getByRole('button', { name: 'Registrar', exact: true }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText(/Atualize a página/)).toBeVisible()
})

test('500 AUDITORIA_NAO_REGISTRADA no encerramento do interesse: o diálogo fecha, a fila é relida e o texto fica no aviso, fora do diálogo', async ({
	page,
}) => {
	const api = await montar(page, { interesses: [{ estado: 'CONTATO_REALIZADO', visita: null }] })
	await entrarEIrParaInteresses(page)
	// o encerramento já foi gravado; só a auditoria falhou
	await page.route(`${API}/interesses/${INTERESSE}/encerrar`, route => {
		api.posts.push({ caminho: `/interesses/${INTERESSE}/encerrar`, corpo: null })
		api.fila = { interesses: [] }
		return responder(route, 500, { error: 'AUDITORIA_NAO_REGISTRADA' })
	})
	const leiturasAntes = api.leituras

	await page.getByRole('button', { name: 'Encerrar', exact: true }).click()
	const dialogo = page.getByRole('dialog', { name: 'Encerrar interesse' })
	await dialogo.getByRole('button', { name: 'Encerrar interesse' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect.poll(() => api.leituras).toBeGreaterThan(leiturasAntes)
	await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible()
	await expect(page.getByText('Ana Paula Santos')).toHaveCount(0)
})
