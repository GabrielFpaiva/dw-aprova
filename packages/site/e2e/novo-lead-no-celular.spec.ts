import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * 06/11 · A gerente cadastra lead pelo celular. Ela não achava o "Novo lead" e cadastrava pelo "Novo
 * cliente", que pede tudo. Duas causas:
 *
 * - o "Novo lead" só existia na visão geral: a tela de Leads, aonde ela vai para cadastrar, não o tinha
 *   em largura nenhuma;
 * - abaixo de 900 px a navbar vira gaveta, e a ação verde ficava atrás do ☰ (só o sino ficava à vista).
 *   Hoje ela é o botão flutuante do canto.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`). O lead sem CPF é do #362.
 */

const API = 'http://localhost:3101'
const CELULAR = { width: 390, height: 844 }

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type, x-hub-modo',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const FILA_DO_GERENTE = {
	indicadores: {
		naFila: 0,
		novosNaSemana: 0,
		contatoPendente: 0,
		vencendoOPrazo: 0,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: 0,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 0, NOVO: 0, CONTATO_PENDENTE: 0, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	corretores: [{ id: '11111111-1111-4111-8111-111111111111', nome: 'Camila Rocha' }],
	leads: [],
}

const FILA_DO_CORRETOR = {
	contagem: {
		TODOS: 0,
		NOVO: 0,
		CONTATO_PENDENTE: 0,
		CONTATO_REALIZADO: 0,
		EM_AVALIACAO: 0,
		SEM_POSSIBILIDADE: 0,
	},
	leads: [],
}

async function entrar(page: Page, papel: 'GERENTE' | 'CORRETOR') {
	const estado = {
		posts: [] as unknown[],
		/** Quantas leituras da fila chegaram à tela depois do cadastro. */
		relidasDepoisDoCadastro: 0,
	}
	/**
	 * A fila relida depois do cadastro demora: o diálogo só pode fechar depois dela. A releitura global de
	 * depois de toda escrita relê a fila de qualquer jeito, então contar leituras não prova a espera.
	 */
	const responderAFila = async (route: Route, fila: unknown) => {
		if (!estado.posts.length) return responder(route, 200, fila)
		await new Promise(resolve => setTimeout(resolve, 1500))
		estado.relidasDepoisDoCadastro += 1
		return responder(route, 200, fila)
	}
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') return responder(route, 200, { id: 'e2e', nome: 'Jhuly Teste', papel })
		if (caminho === '/hub/dono/visao-geral')
			return responder(route, 200, {
				equipe: { corretoresAtivos: 2, correspondentesAtivos: 1, convitesPendentes: 0 },
				liberacoes: [],
				desistencias: [],
				pedidosDoTitular: [],
			})
		if (caminho === '/hub/corretor/visao-geral')
			return responder(route, 200, {
				clientes: { total: 0, novosNoMes: 0 },
				negociacoes: { ativas: 0, aguardandoCaixa: 0 },
				precisaDeVoce: { total: 0, vencendoHoje: 0 },
				fila: [],
			})
		if (caminho === '/hub/dono/leads') return responderAFila(route, FILA_DO_GERENTE)
		if (caminho === '/hub/corretor/leads') return responderAFila(route, FILA_DO_CORRETOR)
		if (caminho === '/leads/cadastro' && req.method() === 'POST') {
			estado.posts.push(JSON.parse(req.postData() as string))
			return responder(route, 201, { clienteId: null, leadId: 'l-novo' })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('jhuly@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	return estado
}

/** Só nome e WhatsApp: o que a gerente tem no primeiro contato. */
async function cadastrarSoComNomeETelefone(page: Page) {
	const dialogo = page.getByRole('dialog', { name: 'Novo lead' })
	await expect(dialogo).toBeVisible()
	await dialogo.getByLabel('Nome completo').fill('Marcos Vieira')
	await dialogo.getByLabel('Telefone (WhatsApp)').pressSequentially('83998765432')
	await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()
	await expect(dialogo).toBeHidden()
}

const navbar = (page: Page) => page.locator('[data-slot="navbar"]')

test.describe('A · o "Novo lead" na tela de Leads', () => {
	test('a gerente cadastra da tela de Leads, e o diálogo fecha com a fila já relida', async ({ page }) => {
		const api = await entrar(page, 'GERENTE')
		await page.goto('/dwhub/leads/lista')
		await expect(page.getByRole('heading', { name: 'Leads', exact: true })).toBeVisible()

		await page.getByRole('button', { name: 'Novo lead', exact: true }).click()
		await cadastrarSoComNomeETelefone(page)

		expect(api.posts).toEqual([{ nome: 'Marcos Vieira', telefone: '83998765432', consentimento: true }])
		// fechou só com a fila relida na tela
		expect(api.relidasDepoisDoCadastro).toBeGreaterThan(0)
		await expect(
			page.getByText('Lead de Marcos Vieira cadastrado e já na fila de leads, esperando um corretor.'),
		).toBeVisible()
	})

	test('o corretor cadastra da tela Meus leads, e o diálogo fecha com a fila já relida', async ({ page }) => {
		const api = await entrar(page, 'CORRETOR')
		await page.goto('/dwhub/leads')
		await expect(page.getByRole('heading', { name: 'Meus leads' })).toBeVisible()

		await page.getByRole('button', { name: 'Novo lead', exact: true }).click()
		await cadastrarSoComNomeETelefone(page)

		expect(api.posts).toEqual([{ nome: 'Marcos Vieira', telefone: '83998765432', consentimento: true }])
		// fechou só com a fila relida na tela
		expect(api.relidasDepoisDoCadastro).toBeGreaterThan(0)
		await expect(page.getByText('Lead de Marcos Vieira cadastrado. Ele está em Meus leads.')).toBeVisible()
	})
})

test.describe('B · no celular, a ação verde é o botão flutuante', () => {
	test.use({ viewport: CELULAR })

	test('na visão geral da gerente, o "Novo lead" está à vista com a gaveta fechada e cadastra', async ({
		page,
	}) => {
		const api = await entrar(page, 'GERENTE')
		const barra = navbar(page)
		await expect(barra.getByRole('button', { name: 'Abrir menu' })).toBeVisible()
		// o menu continua na gaveta
		await expect(barra.getByRole('link', { name: 'Leads' })).toBeHidden()

		// task 124: o botão flutuante mora fora da barra
		const acao = page.getByRole('button', { name: 'Novo lead', exact: true })
		await acao.click()
		await cadastrarSoComNomeETelefone(page)
		expect(api.posts).toHaveLength(1)

		// Codex na #366: o aviso de sucesso sobe para cima do botão flutuante, em vez de cobri-lo
		const aviso = page.locator('.dwhub-aviso-flutuante')
		await expect(aviso).toBeVisible()
		const [a, b] = await Promise.all([aviso.boundingBox(), acao.boundingBox()])
		if (!a || !b) throw new Error('sem medida')
		expect(a.y + a.height).toBeLessThanOrEqual(b.y)
	})

	test('na tela de Leads da gerente, o "Novo lead" está à vista com a gaveta fechada', async ({ page }) => {
		await entrar(page, 'GERENTE')
		await page.goto('/dwhub/leads/lista')
		await expect(page.getByRole('heading', { name: 'Leads', exact: true })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Novo lead', exact: true })).toBeVisible()
	})

	/**
	 * 06/11 (de novo): a ação virou o botão flutuante do canto. Na barra ficam a marca, a lupa, o sino e o ☰, numa
	 * linha só; abaixo de 360 px a marca fica só com o selo. Desde a task 124, no celular o botão é só o "+", e o
	 * "Novo lead" fica como o nome dele.
	 */
	for (const largura of [414, 390, 360, 320]) {
		test(`a ${largura} px a ação é o botão flutuante e a barra cabe numa linha`, async ({ page }) => {
			await page.setViewportSize({ width: largura, height: 844 })
			await entrar(page, 'GERENTE')
			const barra = navbar(page)
			const acao = page.getByRole('button', { name: 'Novo lead', exact: true })
			const lupa = barra.getByRole('button', { name: 'Buscar' })
			const sino = barra.getByRole('link', { name: /^Notificações/ })
			const gaveta = barra.getByRole('button', { name: 'Abrir menu' })
			const marca = barra.getByRole('link', { name: 'DW HUB' })
			await expect(acao).toBeInViewport()
			const [a, l, s, g, m] = await Promise.all([
				acao.boundingBox(),
				lupa.boundingBox(),
				sino.boundingBox(),
				gaveta.boundingBox(),
				marca.boundingBox(),
			])
			if (!a || !l || !s || !g || !m) throw new Error('sem medida')
			const meio = (c: { y: number; height: number }) => c.y + c.height / 2
			for (const c of [l, s, g]) expect(Math.abs(meio(c) - meio(m))).toBeLessThan(2)
			// na ordem: marca, lupa, sino, ☰
			expect(l.x).toBeGreaterThanOrEqual(m.x + m.width)
			expect(s.x).toBeGreaterThanOrEqual(l.x + l.width)
			expect(s.x + s.width).toBeLessThanOrEqual(g.x)
			// flutuante: no canto de baixo à direita, só o "+"
			expect(a.x + a.width).toBeGreaterThan(largura - 40)
			expect(a.y + a.height).toBeGreaterThan(844 - 40)
			expect(a.width).toBe(48)
			await expect(acao.locator('.dwhub-botao-flutuante-texto')).toBeHidden()
			await expect(acao.locator('.dwhub-botao-flutuante-no-celular.lucide-plus')).toBeVisible()
			const rola = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
			expect(rola).toBe(false)
		})
	}

	test('aberta a gaveta, a ação não aparece nela', async ({ page }) => {
		await entrar(page, 'GERENTE')
		const barra = navbar(page)
		await barra.getByRole('button', { name: 'Abrir menu' }).click()
		await expect(barra.getByRole('link', { name: 'Leads' })).toBeInViewport()
		await expect(page.locator('.dwhub-botao-flutuante')).toBeHidden()
	})

	/**
	 * 06/11 (#366): a gaveta aberta piscava. A cada render o `medir()` tirava o `data-gaveta` por um instante, e
	 * isso reiniciava a animação da folha: ela caía e subia de novo. A largura que muda força a medida.
	 */
	test('aberta, a gaveta não reinicia a animação quando a barra é medida de novo', async ({ page }) => {
		await entrar(page, 'GERENTE')
		const barra = navbar(page)
		await barra.getByRole('button', { name: 'Abrir menu' }).click()
		await expect(barra.getByRole('link', { name: 'Leads' })).toBeInViewport()
		await page.waitForTimeout(400)
		await barra.evaluate(nav => {
			;(window as unknown as { subidas: number }).subidas = 0
			nav.addEventListener('animationstart', () => {
				;(window as unknown as { subidas: number }).subidas++
			})
		})
		for (const largura of [380, 390, 370, 390]) {
			await page.setViewportSize({ width: largura, height: 844 })
			await page.waitForTimeout(200)
		}
		expect(await page.evaluate(() => (window as unknown as { subidas: number }).subidas)).toBe(0)
		await expect(barra.getByRole('link', { name: 'Leads' })).toBeInViewport()
	})
})
