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
			'O pedido chegou ao servidor e pode já ter sido concluído. Confira em Imóveis antes de criar de novo.',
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

/* ---------------------------------------------------------------- R1 · D01 durante a releitura */

/** O D01 com duas liberações; a leitura depois da decisão demora `atrasoMs`. Conta os POSTs de cada pedido. */
async function montarD01Lento(page: Page, atrasoMs: number) {
	const estado = { decidiu: false, posts: { s1: 0, s2: 0 } }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/hub/dono/visao-geral') {
			if (estado.decidiu) await new Promise(r => setTimeout(r, atrasoMs))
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
					{
						id: 's2',
						negociacaoId: 'n2',
						cliente: 'Beatriz Almeida',
						solicitante: 'Paulo Reis',
						motivo: 'conferir a certidão',
						criadaEm: new Date().toISOString(),
					},
				],
				desistencias: [],
				pedidosDoTitular: [],
			})
		}
		const decisao = caminho.match(/^\/solicitacoes\/(s1|s2)\/aprovar$/)
		if (decisao && req.method() === 'POST') {
			estado.decidiu = true
			estado.posts[decisao[1] as 's1' | 's2'] += 1
			return responder(route, 409, { error: 'ESTADO_FORA_DO_MAPA' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA' })
	})
	return estado
}

test('D01: enquanto a fila é relida depois do 409, o primário segue ocupado e um segundo clique não manda outro POST', async ({
	page,
}) => {
	const api = await montarD01Lento(page, 1500)
	await entrarComoGerente(page)
	await expect(page.getByText('Carlos Henrique Lima')).toBeVisible()

	await page.getByRole('button', { name: 'Autorizar acesso' }).first().click()
	const dialogo = page.getByRole('dialog', { name: 'Autorizar acesso' })
	const primario = dialogo.getByRole('button', { name: 'Autorizar acesso' })
	await primario.click()
	await expect.poll(() => api.posts.s1).toBe(1)

	// a releitura está em voo (1500 ms): a decisão ainda não terminou para quem olha
	await expect(primario).toHaveAttribute('aria-busy', 'true', { timeout: 500 })
	await primario.click({ force: true, timeout: 500 }).catch(() => {})

	await expect(dialogo.getByText(/Este pedido mudou e não pode mais ser decidido/)).toBeVisible()
	expect(api.posts.s1).toBe(1)
})

test('D01: durante a releitura depois do 409 o diálogo fica bloqueado, e terminada ela o texto aparece nesse mesmo diálogo', async ({
	page,
}) => {
	const api = await montarD01Lento(page, 1500)
	await entrarComoGerente(page)
	await expect(page.getByText('Carlos Henrique Lima')).toBeVisible()
	await expect(page.getByText('Beatriz Almeida')).toBeVisible()

	await page.getByRole('button', { name: 'Autorizar acesso' }).first().click()
	const dialogo = page.getByRole('dialog', { name: 'Autorizar acesso' })
	await expect(dialogo.getByText(/Carlos Henrique Lima/)).toBeVisible()
	await dialogo.getByRole('button', { name: 'Autorizar acesso' }).click()
	await expect.poll(() => api.posts.s1).toBe(1)

	// a releitura está em voo (1500 ms): não há como trocar de pedido, nem pelo botão nem pelo Esc
	await expect(dialogo.getByRole('button', { name: /^(Cancelar|Voltar)$/ })).toBeDisabled({ timeout: 500 })
	await page.keyboard.press('Escape')
	await expect(dialogo).toBeVisible()
	await expect(dialogo.getByText(/Carlos Henrique Lima/)).toBeVisible()
	await expect(dialogo.getByText(/Este pedido mudou/)).toHaveCount(0)

	// terminada a releitura, o texto aparece no diálogo do pedido que foi decidido, e nada foi mandado do outro
	await expect(dialogo.getByText(/Este pedido mudou e não pode mais ser decidido/)).toBeVisible()
	await expect(dialogo.getByText(/Carlos Henrique Lima/)).toBeVisible()
	expect(api.posts.s1).toBe(1)
	expect(api.posts.s2).toBe(0)
})

/* ---------------------------------------------------------------- R2 · A16, limite da resposta */

test('A16: 5001 caracteres na resposta mostram o aviso de limite, desligam o primário e não cortam nada', async ({
	page,
}) => {
	const posts: unknown[] = []
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/hub/admin/pedidos-do-titular/p1') {
			const agora = Date.now()
			return responder(route, 200, {
				pedido: {
					id: 'p1',
					tipo: 'COMPARTILHAMENTO',
					canal: 'EMAIL',
					estado: 'EM_ANALISE',
					descricao: 'Quero saber com quem os meus dados são compartilhados.',
					recebidoEm: new Date(agora - 3 * 86_400_000).toISOString(),
					venceEm: new Date(agora + 12 * 86_400_000).toISOString(),
					diasRestantes: 12,
					meioConfirmacao: 'CONTATO_CADASTRADO',
					motivoRecusa: null,
					respostaEmail: null,
					respostaCanal: null,
					registradoPor: 'Ana Lima',
					encerradoEm: null,
				},
				titular: {
					clienteId: 'c1',
					leadId: null,
					nome: 'Ana Paula Santos',
					cpf: '529.982.247-25',
					email: 'ana.paula@example.com',
					telefone: '83999990000',
					endereco: null,
					ehLead: false,
					negociacaoAtiva: false,
					situacao: {
						negociacao: null,
						processo: null,
						contratoAssinado: false,
						corretor: null,
						correspondente: null,
					},
				},
				respostaSugerida: null,
				copia: null,
				historico: [],
			})
		}
		if (caminho.startsWith('/titular/pedidos/p1/') && req.method() === 'POST') {
			posts.push(req.postDataJSON())
			return responder(route, 200, {})
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA' })
	})
	await entrarComoGerente(page)
	await page.goto('/dwhub/pedidos-do-titular/p1')
	await page.getByRole('button', { name: 'Enviar resposta' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Enviar resposta' })
	const campo = dialogo.getByLabel('Resposta ao titular')

	await campo.fill('a'.repeat(5001))

	await expect.soft(campo).toHaveValue(/^a{5001}$/)
	await expect.soft(dialogo.getByText(/limite|5\.?000/i)).toBeVisible()
	await expect.soft(dialogo.getByRole('button', { name: 'Enviar resposta' })).toBeDisabled()
	expect.soft(posts).toHaveLength(0)
})

/* ---------------------------------------------------------------- R3 · A22, o clique depois do 500 */

async function criarEmpreendimentoComSaidaInvalida(page: Page) {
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
	await expect(page.getByText(/pode já ter sido concluído/)).toBeVisible()
	return posts
}

test('novo empreendimento: depois do 500 pós-commit, um segundo clique em "Criar empreendimento" não manda outro POST', async ({
	page,
}) => {
	const posts = await criarEmpreendimentoComSaidaInvalida(page)
	expect(posts).toHaveLength(1)

	// um POST a mais chegaria em milissegundos (a API é falsa): 1 s sem ele é o "não mandou"
	const segundo = page
		.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname === '/empreendimentos', {
			timeout: 1000,
		})
		.then(
			() => true,
			() => false,
		)
	await page
		.getByRole('button', { name: 'Criar empreendimento' })
		.click({ force: true, timeout: 1000 })
		.catch(() => {})

	expect(await segundo).toBe(false)
	expect(posts).toHaveLength(1)
})

test('novo empreendimento: depois do 500 pós-commit, o texto manda conferir em Imóveis', async ({ page }) => {
	await criarEmpreendimentoComSaidaInvalida(page)
	await expect(page.getByText(/pode já ter sido concluído.*Imóveis/)).toBeVisible({ timeout: 1000 })
})

/* ---------------------------------------------------------------- R4 · A22, a galeria depois do 500 */

test('novo empreendimento: escolher imagem na galeria depois do 500 pós-commit não apaga o aviso nem religa o primário', async ({
	page,
}) => {
	await criarEmpreendimentoComSaidaInvalida(page)
	await page.route('https://storage.e2e.test/**', route =>
		route.fulfill({ status: 200, headers: CORS, body: '' }),
	)
	await page.route(`${API}/empreendimentos/galeria`, async route => {
		if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		return responder(route, 200, { chave: 'galeria/e2e-1.png', uploadUrl: 'https://storage.e2e.test/up' })
	})
	const aviso = page.getByText(/Confira em Imóveis/)
	await expect(aviso).toBeVisible()

	await page.getByLabel('Adicionar imagens').setInputFiles({
		name: 'fachada.png',
		mimeType: 'image/png',
		buffer: Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
			'base64',
		),
	})
	// a imagem entra na galeria: o envio terminou e é aí que o aviso era apagado
	await expect(page.getByRole('img', { name: 'Imagem 1 da galeria' })).toBeVisible()

	await expect(aviso).toBeVisible()
	await expect(page.getByRole('button', { name: 'Criar empreendimento' })).toBeDisabled()
})

/* ---------------------------------------------------------------- R5 · A21, o clique depois do 500 */

test('registrar pedido do titular: depois do 500 pós-commit o primário não religa e o texto diz que o pedido pode já ter sido registrado', async ({
	page,
}) => {
	const posts: unknown[] = []
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/titular/pedidos' && req.method() === 'POST') {
			posts.push(req.postDataJSON())
			return responder(route, 500, { error: 'SAIDA_INVALIDA' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA' })
	})
	await page.route(/\/hub\/admin\/pedidos-do-titular\/titulares\?.*$/, route =>
		responder(route, 200, {
			titulares: [
				{
					clienteId: 'c1',
					leadId: null,
					nome: 'Ana Paula Santos',
					cpf: '529.982.247-25',
					telefone: null,
					ehLead: false,
				},
			],
		}),
	)
	await page.route(/\/hub\/admin\/pedidos-do-titular(\?.*)?$/, route =>
		responder(route, 200, {
			indicadores: {
				abertos: 0,
				aguardandoTitular: 0,
				vencemEmAte3Dias: 0,
				proximoVencimento: null,
				respondidosNoMes: 0,
				recusadosNoMes: 0,
			},
			abas: { TODOS: 0, ABERTOS: 0, AGUARDANDO_TITULAR: 0, RESPONDIDOS: 0, RECUSADOS: 0 },
			pedidos: [],
		}),
	)
	await entrarComoGerente(page)
	await page.goto('/dwhub/pedidos-do-titular?registrar=1')
	const dialogo = page.getByRole('dialog', { name: 'Registrar pedido do titular' })
	await dialogo.getByLabel('Titular', { exact: true }).fill('ana')
	await dialogo.getByRole('button', { name: /Ana Paula Santos/ }).click()
	await dialogo.getByLabel('O que o titular pediu').fill('Quer uma cópia dos dados')
	await dialogo.getByRole('button', { name: 'Registrar pedido' }).click()
	await expect(dialogo.getByRole('alert')).toBeVisible()
	expect(posts).toHaveLength(1)

	// um POST a mais chegaria em milissegundos (a API é falsa): 1 s sem ele é o "não mandou"
	const segundo = page
		.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname === '/titular/pedidos', {
			timeout: 1000,
		})
		.then(
			() => true,
			() => false,
		)
	await dialogo
		.getByRole('button', { name: 'Registrar pedido' })
		.click({ force: true, timeout: 1000 })
		.catch(() => {})

	expect.soft(await segundo, 'um segundo clique mandou outro POST /titular/pedidos').toBe(false)
	expect.soft(posts).toHaveLength(1)
	await expect.soft(dialogo.getByText(/pode já ter sido registrado/)).toBeVisible({ timeout: 1000 })
})
