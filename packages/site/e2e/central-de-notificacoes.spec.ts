import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * G02 · a central de notificações e o sino da navbar (task 23). A API é falsa (`page.route`), com a caixa
 * em memória: o recorte por destinatário é provado no Postgres
 * (`packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts`); aqui, o que a tela faz: o sino
 * que acende e apaga, a lista por aba, o "Marcar todas" e o clique no aviso, que marca como lido e leva à tela
 * de onde ele veio (o aviso sem tela só se marca).
 */

const API = 'http://localhost:3101'
const LEAD = '11111111-1111-4111-8111-111111111111'
const NEGOCIACAO = '22222222-2222-4222-8222-222222222222'
const PROCESSO = '33333333-3333-4333-8333-333333333333'
const CLIENTE = '44444444-4444-4444-8444-444444444444'

type Papel = 'CORRETOR' | 'CORRESPONDENTE' | 'GERENTE' | 'FINANCEIRO'

interface Aviso {
	id: string
	tipo: string
	titulo: string
	descricao: string
	entidade: string
	entidadeId: string
	clienteId: string | null
	lida: boolean
	criadaEm: string
}

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const minutosAtras = (min: number) => new Date(Date.now() - min * 60_000).toISOString()

const DO_CORRETOR: Aviso[] = [
	{
		id: 'a1',
		tipo: 'LEAD_ENVIADO',
		titulo: 'Lead enviado a você · aceite em 5 minutos',
		descricao: 'Ana Paula Santos · aceite em até 5 minutos, até 14:32',
		entidade: 'lead',
		entidadeId: LEAD,
		clienteId: null,
		lida: false,
		criadaEm: minutosAtras(0),
	},
	{
		id: 'a2',
		tipo: 'SIMULACAO_PRONTA',
		titulo: 'Simulação pronta',
		descricao: 'Carlos Henrique Lima · a simulação foi registrada',
		entidade: 'negociacao',
		entidadeId: NEGOCIACAO,
		clienteId: CLIENTE,
		lida: false,
		criadaEm: minutosAtras(40),
	},
	{
		id: 'a3',
		tipo: 'FOLLOW_UP',
		titulo: 'Follow-up do mês',
		descricao: 'Diego Barros · hoje é dia de voltar a falar com ele',
		entidade: 'follow_up',
		entidadeId: CLIENTE,
		clienteId: CLIENTE,
		lida: true,
		criadaEm: minutosAtras(60 * 26),
	},
]

const DO_CORRESPONDENTE: Aviso[] = [
	{
		id: 'b1',
		tipo: 'PROCESSO_ATRIBUIDO',
		titulo: 'Processo atribuído a você',
		descricao: 'Bruna Costa · a documentação foi anexada',
		entidade: 'processo_caixa',
		entidadeId: PROCESSO,
		clienteId: CLIENTE,
		lida: false,
		criadaEm: minutosAtras(5),
	},
]

/** A caixa de um Gerente que recebe a sobra dos dois papéis (`responsavelOuGerentes`). */
const DO_GERENTE: Aviso[] = [
	{
		id: 'g1',
		tipo: 'DOCUMENTO_PARA_REVISAR',
		titulo: 'Documento para revisar',
		descricao: 'Comprovante de renda de Bruna Costa, anexado por Marcos Silva',
		entidade: 'documento',
		entidadeId: PROCESSO,
		clienteId: CLIENTE,
		lida: false,
		criadaEm: minutosAtras(10),
	},
	{
		id: 'g2',
		tipo: 'PENDENCIA_DO_CORRESPONDENTE',
		titulo: 'Retorno da Caixa com exigência',
		descricao: 'Bruna Costa · a Caixa pediu correção',
		entidade: 'cliente',
		entidadeId: CLIENTE,
		clienteId: CLIENTE,
		lida: false,
		criadaEm: minutosAtras(30),
	},
]

/** A caixa de quem entra, em memória, e o que a tela pediu à API. */
async function montarApi(page: Page, papel: Papel, avisos: Aviso[]) {
	const caixa = avisos.map(aviso => ({ ...aviso }))
	const pedidos: { metodo: string; url: string; tipos?: string[] }[] = []
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'e2e', nome: 'Ana Lima', papel }))
	// as telas de destino não importam aqui: sem dado, elas mostram o erro dentro do quadro
	await page.route(new RegExp(`^${API}/(hub|financeiros|follow-ups|leads)(/|\\?|$)`), route =>
		route.fulfill({ status: 500, body: '' }),
	)
	await page.route(new RegExp(`^${API}/notificacoes(\\?.*)?$`), route => {
		const url = new URL(route.request().url())
		pedidos.push({ metodo: route.request().method(), url: url.pathname + url.search })
		const naoLidas = url.searchParams.get('naoLidas') === 'true'
		const limite = Number(url.searchParams.get('limite') ?? 50)
		const tipos = url.searchParams.get('tipos')?.split(',')
		const naAba = caixa.filter(aviso => (!naoLidas || !aviso.lida) && (!tipos || tipos.includes(aviso.tipo)))
		const porTipo: Record<string, number> = {}
		const naoLidasPorTipo: Record<string, number> = {}
		for (const aviso of caixa) {
			porTipo[aviso.tipo] = (porTipo[aviso.tipo] ?? 0) + 1
			if (!aviso.lida) naoLidasPorTipo[aviso.tipo] = (naoLidasPorTipo[aviso.tipo] ?? 0) + 1
		}
		return json(route, {
			itens: naAba.slice(0, limite),
			contagem: {
				total: caixa.length,
				naoLidas: caixa.filter(a => !a.lida).length,
				porTipo,
				naoLidasPorTipo,
			},
			limite,
			offset: 0,
		})
	})
	await page.route(new RegExp(`^${API}/notificacoes/[^/]+/lida$`), route => {
		const id = new URL(route.request().url()).pathname.split('/')[2]
		pedidos.push({ metodo: route.request().method(), url: `/notificacoes/${id}/lida` })
		const aviso = caixa.find(a => a.id === id)
		if (aviso) aviso.lida = true
		return route.fulfill({ status: 204, body: '' })
	})
	await page.route(`${API}/notificacoes/lidas`, route => {
		const corpo = route.request().postDataJSON() as { tipos?: string[] } | null
		pedidos.push({
			metodo: route.request().method(),
			url: '/notificacoes/lidas',
			...(corpo?.tipos ? { tipos: corpo.tipos } : {}),
		})
		const alvo = caixa.filter(a => !a.lida && (!corpo?.tipos || corpo.tipos.includes(a.tipo)))
		for (const aviso of alvo) aviso.lida = true
		return json(route, { quantidade: alvo.length })
	})
	return pedidos
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const sino = (page: Page) => page.locator('a.dwhub-notificacoes')
const marcador = (page: Page) => page.locator('.dwhub-notificacoes-marcador')
const linha = (page: Page, titulo: string) => page.locator('.dwhub-notificacao', { hasText: titulo })

test.describe('Hub · G02 central de notificações', () => {
	test('o sino acende com não lidas e leva à central, sem recarregar a página', async ({ page }) => {
		await montarApi(page, 'CORRETOR', DO_CORRETOR)
		await entrar(page)
		let carregamentos = 0
		page.on('load', () => {
			carregamentos++
		})

		await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações, 2 não lidas')
		await expect(marcador(page)).toBeVisible()
		await sino(page).click()

		await expect(page).toHaveURL(/\/dwhub\/notificacoes$/)
		await expect(page.getByRole('heading', { name: 'Notificações' })).toBeVisible()
		await expect(page.getByRole('tab', { name: /Não lidas\s+2/ })).toHaveAttribute('aria-selected', 'true')
		await expect(page.getByRole('tab', { name: /Todas\s+3/ })).toBeVisible()
		await expect(linha(page, 'Lead enviado a você')).toBeVisible()
		await expect(linha(page, 'Follow-up do mês')).toHaveCount(0)
		expect(carregamentos).toBe(0)
	})

	test('clicar no aviso marca como lido, e "Marcar todas" apaga o sino sem recarregar', async ({ page }) => {
		const pedidos = await montarApi(page, 'CORRETOR', DO_CORRETOR)
		await entrar(page)
		await sino(page).click()
		await expect(linha(page, 'Simulação pronta')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Marcar como lida' })).toHaveCount(0)

		// a tela de destino mostra o erro (o mock devolve 500), e tudo bem: o que conta é o PATCH no caminho
		await linha(page, 'Simulação pronta').getByRole('link').click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${NEGOCIACAO}$`))
		await expect.poll(() => pedidos).toContainEqual({ metodo: 'PATCH', url: '/notificacoes/a2/lida' })

		await sino(page).click()
		await expect(page).toHaveURL(/\/dwhub\/notificacoes$/)
		await expect(linha(page, 'Simulação pronta')).toHaveCount(0)
		await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações, 1 não lida')

		await page.getByRole('button', { name: 'Marcar todas como lidas' }).click()
		await expect(page.getByText('Nenhuma notificação não lida. As lidas ficam em Todas.')).toBeVisible()
		await expect(marcador(page)).toHaveCount(0)
		await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações')
		await expect(page.getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled()
		expect(pedidos).toContainEqual({ metodo: 'POST', url: '/notificacoes/lidas' })
	})

	/** C-18: o aviso sem tela para o papel não é link; o clique só o marca como lido, sem sair da central. */
	test('o aviso sem destino marca como lido no clique, sem sair da central', async ({ page }) => {
		const pedidos = await montarApi(page, 'CORRESPONDENTE', [
			{
				id: 'c1',
				tipo: 'AVISO_LGPD',
				titulo: 'Correção de dados',
				descricao: 'Bruna Costa pediu a correção dos dados dela',
				entidade: 'cliente',
				entidadeId: CLIENTE,
				clienteId: CLIENTE,
				lida: false,
				criadaEm: minutosAtras(3),
			},
		])
		await entrar(page)
		await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações, 1 não lida')
		await sino(page).click()

		const botao = page.getByRole('button', { name: /Correção de dados.*, marcar como lida$/ })
		await expect(botao).toBeVisible()
		await expect(linha(page, 'Correção de dados').getByRole('link')).toHaveCount(0)
		await botao.click()

		await expect.poll(() => pedidos).toContainEqual({ metodo: 'PATCH', url: '/notificacoes/c1/lida' })
		await expect(page).toHaveURL(/\/dwhub\/notificacoes$/)
		await expect(linha(page, 'Correção de dados')).toHaveCount(0)
		await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações')
		await expect(marcador(page)).toHaveCount(0)
	})

	test('a aba "Todas" mostra as lidas', async ({ page }) => {
		const pedidos = await montarApi(page, 'CORRETOR', DO_CORRETOR)
		await entrar(page)
		await sino(page).click()

		await page.getByRole('tab', { name: /Todas/ }).click()
		await expect(linha(page, 'Follow-up do mês')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Marcar como lida' })).toHaveCount(0)
		expect(pedidos.map(p => p.url)).toContain('/notificacoes?limite=50')
	})

	/** O lead enviado tem 5 minutos: o clique leva à B02 com ele no endereço (130.7: no celular abre a folha dele). */
	test('clicar no lead enviado marca como lido e leva àquele lead na B02', async ({ page }) => {
		const pedidos = await montarApi(page, 'CORRETOR', DO_CORRETOR)
		await entrar(page)
		await sino(page).click()

		await linha(page, 'Lead enviado a você').getByRole('link').click()
		await expect(page).toHaveURL(/\/dwhub\/leads\?lead=11111111-1111-4111-8111-111111111111$/)
		await expect.poll(() => pedidos).toContainEqual({ metodo: 'PATCH', url: '/notificacoes/a1/lida' })
	})

	/** Cada um vê só a sua caixa: a rota não leva destinatário, ele sai da sessão na API. */
	test('o correspondente vê a caixa dele, e o aviso leva ao processo', async ({ page }) => {
		const pedidos = await montarApi(page, 'CORRESPONDENTE', DO_CORRESPONDENTE)
		await entrar(page)
		await sino(page).click()

		await expect(linha(page, 'Processo atribuído a você')).toBeVisible()
		await expect(linha(page, 'Lead enviado a você')).toHaveCount(0)
		for (const pedido of pedidos) expect(pedido.url).not.toMatch(/destinatario/i)

		await linha(page, 'Processo atribuído a você').getByRole('link').click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/financiamentos/${PROCESSO}$`))
	})

	test('no celular, o sino fica na barra com a gaveta fechada', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await montarApi(page, 'CORRETOR', DO_CORRETOR)
		await entrar(page)

		await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeVisible()
		await expect(sino(page)).toBeVisible()
		await expect(page.locator('.dwhub-navbar-acoes .dwhub-perfil')).toBeHidden()
		await sino(page).click()
		await expect(page).toHaveURL(/\/dwhub\/notificacoes$/)
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
	})

	/** Filtros de 20/10: o Gerente separa o que é do correspondente e marca só isso. */
	test('o Gerente filtra o que é do correspondente e marca só o filtro', async ({ page }) => {
		const pedidos = await montarApi(page, 'GERENTE', DO_GERENTE)
		await entrar(page)
		await sino(page).click()

		await page.getByRole('button', { name: /^Filtrar por quem age/ }).click()
		await page.getByRole('option', { name: /^Correspondente/ }).click()

		await expect(page).toHaveURL(/quem=CORRESPONDENTE/)
		await expect(linha(page, 'Documento para revisar')).toBeVisible()
		await expect(linha(page, 'Retorno da Caixa com exigência')).toHaveCount(0)
		expect(pedidos.map(p => decodeURIComponent(p.url))).toContain(
			'/notificacoes?naoLidas=true&limite=50&tipos=DOCUMENTO_PARA_REVISAR,PROCESSO_PARADO,PROCESSO_ATRIBUIDO',
		)

		await page.getByRole('button', { name: 'Marcar estas como lidas' }).click()
		await expect
			.poll(() => pedidos.find(p => p.url === '/notificacoes/lidas')?.tipos)
			.toEqual(['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO', 'PROCESSO_ATRIBUIDO'])
		await expect(page.getByText('Nenhuma notificação não lida para o correspondente.')).toBeVisible()

		// a do corretor continua não lida
		await page.getByRole('button', { name: /^Filtrar por quem age/ }).click()
		await page.getByRole('option', { name: /^Todos os responsáveis/ }).click()
		await expect(linha(page, 'Retorno da Caixa com exigência')).toBeVisible()
	})

	/** C-13: a 390 px, a barra de filtros do Gerente quebra linha sem rolagem lateral, com o menu aberto. */
	test('no celular, a barra de filtros cabe sem rolagem lateral', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await montarApi(page, 'GERENTE', DO_GERENTE)
		await entrar(page)
		await page.goto('/dwhub/notificacoes?aba=todas&assunto=documentos')
		await expect(page.locator('.dwhub-filtros')).toBeVisible()
		const largura = () => page.evaluate(() => document.documentElement.scrollWidth)
		expect(await largura()).toBeLessThanOrEqual(390)
		await page.getByRole('button', { name: /^Filtrar por quem age/ }).click()
		await expect(page.getByRole('option', { name: /^Correspondente/ })).toBeVisible()
		expect(await largura()).toBeLessThanOrEqual(390)
	})
})

const AVISO_SEM_DESTINO: Aviso = {
	id: 'c1',
	tipo: 'AVISO_LGPD',
	titulo: 'Correção de dados',
	descricao: 'Bruna Costa pediu a correção dos dados dela',
	entidade: 'cliente',
	entidadeId: CLIENTE,
	clienteId: CLIENTE,
	lida: false,
	criadaEm: minutosAtras(3),
}

test.describe('foco depois da ação (revisão 1, classe §6)', () => {
	test('foco depois da ação: a linha sem destino, em "Não lidas", sai da lista e o foco não cai no body', async ({
		page,
	}) => {
		const pedidos = await montarApi(page, 'CORRESPONDENTE', [AVISO_SEM_DESTINO])
		await entrar(page)
		await page.goto('/dwhub/notificacoes')
		const botao = page.getByRole('button', { name: /Correção de dados.*, marcar como lida$/ })
		await expect(botao).toBeVisible()
		await botao.focus()
		await page.keyboard.press('Enter')

		await expect.poll(() => pedidos).toContainEqual({ metodo: 'PATCH', url: '/notificacoes/c1/lida' })
		await expect(linha(page, 'Correção de dados')).toHaveCount(0)
		await expect(page.locator('.dwhub-painel-corpo > [tabindex="-1"]')).toBeFocused()
	})

	test('foco depois da ação: a linha sem destino, em "Todas", vira texto e o foco não cai no body', async ({
		page,
	}) => {
		const pedidos = await montarApi(page, 'CORRESPONDENTE', [AVISO_SEM_DESTINO])
		await entrar(page)
		await page.goto('/dwhub/notificacoes?aba=todas')
		const botao = page.getByRole('button', { name: /Correção de dados.*, marcar como lida$/ })
		await expect(botao).toBeVisible()
		await botao.focus()
		await page.keyboard.press('Enter')

		await expect.poll(() => pedidos).toContainEqual({ metodo: 'PATCH', url: '/notificacoes/c1/lida' })
		await expect(page.getByRole('button', { name: /Correção de dados.*, marcar como lida$/ })).toHaveCount(0)
		await expect(linha(page, 'Correção de dados')).toBeVisible()
		await expect(page.locator('.dwhub-painel-corpo > [tabindex="-1"]')).toBeFocused()
	})

	test('foco depois da ação: "Marcar estas como lidas" desliga o botão e o foco não cai no body', async ({
		page,
	}) => {
		const pedidos = await montarApi(page, 'GERENTE', DO_GERENTE)
		await entrar(page)
		await page.goto('/dwhub/notificacoes?quem=CORRESPONDENTE')
		const marcar = page.getByRole('button', { name: 'Marcar estas como lidas' })
		await expect(marcar).toBeEnabled()
		await marcar.focus()
		await page.keyboard.press('Enter')

		await expect.poll(() => pedidos.find(p => p.url === '/notificacoes/lidas')?.metodo).toBe('POST')
		await expect(page.getByText('Nenhuma notificação não lida para o correspondente.')).toBeVisible()
		await expect(marcar).toBeDisabled()
		await expect(page.locator('.dwhub-painel-corpo > [tabindex="-1"]')).toBeFocused()
	})

	test('foco depois da ação: a barra de filtros desmonta ao voltar a "Todos os responsáveis" e o foco não cai no body', async ({
		page,
	}) => {
		const pedidos = await montarApi(page, 'GERENTE', DO_GERENTE)
		await entrar(page)
		await page.goto('/dwhub/notificacoes?quem=CORRESPONDENTE')
		const marcar = page.getByRole('button', { name: 'Marcar estas como lidas' })
		await marcar.focus()
		await page.keyboard.press('Enter')
		await expect.poll(() => pedidos.find(p => p.url === '/notificacoes/lidas')?.metodo).toBe('POST')
		await expect(page.getByText('Nenhuma notificação não lida para o correspondente.')).toBeVisible()

		const gatilho = page.getByRole('button', { name: /^Filtrar por quem age/ })
		await gatilho.focus()
		await page.keyboard.press('Enter')
		const opcao = page.getByRole('option', { name: /^Todos os responsáveis/ })
		await expect(opcao).toBeVisible()
		await opcao.focus()
		await page.keyboard.press('Enter')

		await expect(linha(page, 'Retorno da Caixa com exigência')).toBeVisible()
		await expect(page.locator('.dwhub-filtros')).toHaveCount(0)
		await expect(page.locator('.dwhub-painel-corpo > [tabindex="-1"]')).toBeFocused()
	})

	test('foco depois da ação: o seletor de tipo some e o foco vai à lista', async ({ page }) => {
		// só um tipo com aviso dentro de Documentos: ao voltar a "Todos os tipos", o seletor de tipo não tem o que escolher
		const retornoDaCaixa: Aviso = {
			...DO_GERENTE[1],
			id: 'g3',
			tipo: 'RETORNO_DA_CAIXA',
			titulo: 'Caixa respondeu a simulação',
		}
		await montarApi(page, 'GERENTE', [DO_GERENTE[0], retornoDaCaixa])
		await entrar(page)
		await page.goto('/dwhub/notificacoes?assunto=documentos&tipo=DOCUMENTO_PARA_REVISAR')
		await expect(linha(page, 'Documento para revisar')).toBeVisible()

		const gatilhoDoTipo = page.getByRole('button', { name: /^Filtrar por tipo/ })
		await gatilhoDoTipo.focus()
		await page.keyboard.press('Enter')
		const opcao = page.getByRole('option', { name: /^Todos os tipos/ })
		await expect(opcao).toBeVisible()
		await opcao.focus()
		await page.keyboard.press('Enter')

		await expect(gatilhoDoTipo).toHaveCount(0)
		await expect(page.getByRole('button', { name: /^Filtrar por assunto/ })).toBeVisible()
		await expect(page.locator('.dwhub-painel-corpo > [tabindex="-1"]')).toBeFocused()
	})

	test('foco depois da ação: o "Ver mais" some na última página e o foco vai à lista', async ({ page }) => {
		const avisos: Aviso[] = Array.from({ length: 51 }, (_, i) => ({
			...AVISO_SEM_DESTINO,
			id: `v${i + 1}`,
			titulo: `Aviso numero ${i + 1}`,
			criadaEm: minutosAtras(i + 1),
		}))
		await montarApi(page, 'CORRESPONDENTE', avisos)
		await entrar(page)
		await page.goto('/dwhub/notificacoes?aba=todas')
		const verMais = page.getByRole('button', { name: 'Ver mais' })
		await expect(verMais).toBeVisible()
		await expect(linha(page, 'Aviso numero 50')).toBeVisible()
		await verMais.focus()
		await page.keyboard.press('Enter')

		await expect(linha(page, 'Aviso numero 51')).toBeVisible()
		await expect(verMais).toHaveCount(0)
		await expect(page.locator('.dwhub-painel-corpo > [tabindex="-1"]')).toBeFocused()
	})

	test('a guarda não rola a página ao devolver o foco', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 })
		const avisos: Aviso[] = Array.from({ length: 20 }, (_, i) => ({
			...AVISO_SEM_DESTINO,
			id: `r${i + 1}`,
			titulo: `Aviso rolagem ${i + 1}`,
			criadaEm: minutosAtras(i + 1),
		}))
		await montarApi(page, 'CORRESPONDENTE', avisos)
		await entrar(page)
		await page.goto('/dwhub/notificacoes?aba=todas')
		const lista = page.locator('.dwhub-notificacoes-lista')
		await expect(lista).toBeVisible()
		const rolagem = () => page.evaluate(() => window.scrollY)
		const y0 = await rolagem()

		const marcarTodas = page.getByRole('button', { name: 'Marcar todas como lidas' })
		await expect(marcarTodas).toBeEnabled()
		// a splash do hub cobre a tela enquanto carrega: um clique por coordenada cairia nela
		await expect(page.locator('.dwhub-splash')).toHaveCount(0)
		// o clique é do mouse na posição do botão: o `click()` do Playwright rola o botão para a vista e mediria a rolagem dele, não a da guarda
		// a página assenta (fonte, hidratação) antes de a posição valer: espera a caixa do botão repetir em dois quadros
		const quadro = () =>
			page.evaluate(
				() => new Promise<void>(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
			)
		await expect
			.poll(async () => {
				const antes = JSON.stringify(await marcarTodas.boundingBox())
				await quadro()
				return antes === JSON.stringify(await marcarTodas.boundingBox())
			})
			.toBe(true)
		const caixa = await marcarTodas.boundingBox()
		if (!caixa) throw new Error('o botão "Marcar todas como lidas" não tem caixa')
		await page.mouse.click(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2)
		await expect(marcarTodas).toBeDisabled()

		expect(await rolagem()).toBe(y0)
	})
})
