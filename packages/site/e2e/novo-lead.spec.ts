import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B01 · Novo lead (task 18): o verde da navbar abre o diálogo, que manda `POST /leads/cadastro`.
 *
 * `packages/api` não roda aqui: a API falsa guarda o que o POST recebeu e põe o lead na fila do dia
 * da leitura seguinte, como a `VisaoGeralCorretor` faria. Que o lead nasce na carteira, sem jornada e
 * na B02 é da API, em `CadastrarLeadPeloHub.test.ts`.
 */

const API = 'http://localhost:3101'
const CLIENTE_EXISTENTE = '33333333-3333-4333-8333-333333333333'

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

type RespostaDoCadastro = { status: number; corpo: unknown } | 'cair'

async function montarApi(page: Page, papel: 'CORRETOR' | 'GERENTE' = 'CORRETOR') {
	const estado = {
		posts: [] as unknown[],
		leiturasDaVisaoGeral: 0,
		leadNaFila: null as string | null,
		resposta: { status: 201, corpo: { clienteId: 'c-novo', leadId: 'l-novo' } } as RespostaDoCadastro,
	}
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname

		if (caminho === '/equipe/me') return responder(route, 200, { id: 'e2e', nome: 'Marina Souza', papel })
		if (caminho === '/hub/dono/visao-geral') {
			estado.leiturasDaVisaoGeral += 1
			return responder(route, 200, {
				equipe: { corretoresAtivos: 2, correspondentesAtivos: 1, convitesPendentes: 0 },
				liberacoes: [],
				desistencias: [],
				pedidosDoTitular: [],
			})
		}
		if (caminho === '/hub/corretor/visao-geral') {
			estado.leiturasDaVisaoGeral += 1
			// a releitura depois do cadastro demora: o diálogo só pode fechar depois dela
			if (estado.leadNaFila) await new Promise(resolve => setTimeout(resolve, 1500))
			return responder(route, 200, {
				clientes: { total: 3, novosNoMes: 1 },
				negociacoes: { ativas: 0, aguardandoCaixa: 0 },
				precisaDeVoce: { total: estado.leadNaFila ? 1 : 0, vencendoHoje: 0 },
				fila: estado.leadNaFila
					? [
							{
								tipo: 'LEAD_SEM_CONTATO',
								clienteId: 'c-novo',
								cliente: estado.leadNaFila,
								detalhe: 'Lead sem contato desde a captura',
								desdeEm: new Date().toISOString(),
								href: '/dwhub/leads',
							},
						]
					: [],
			})
		}
		if (caminho === '/leads/cadastro' && req.method() === 'POST') {
			const corpo = JSON.parse(req.postData() as string)
			estado.posts.push(corpo)
			if (estado.resposta === 'cair') return route.abort('connectionreset')
			if (estado.resposta.status === 201) estado.leadNaFila = corpo.nome
			return responder(route, estado.resposta.status, estado.resposta.corpo)
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	return estado
}

async function entrarNaB01(page: Page, papel: 'CORRETOR' | 'GERENTE' = 'CORRETOR') {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const api = await montarApi(page, papel)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	if (papel === 'CORRETOR') await expect(page.getByText('Ninguém na sua fila agora.')).toBeVisible()
	return api
}

async function preencher(
	page: Page,
	campos: { nome: string; cpf: string; telefone: string; email?: string },
) {
	const dialogo = page.getByRole('dialog', { name: 'Novo lead' })
	await dialogo.getByLabel('Nome completo').fill(campos.nome)
	await dialogo.getByLabel('CPF').pressSequentially(campos.cpf)
	await dialogo.getByLabel('Telefone (WhatsApp)').pressSequentially(campos.telefone)
	if (campos.email) await dialogo.getByLabel('E-mail (opcional)').fill(campos.email)
	// task 84: obrigatório, como na A14
	await dialogo.getByLabel('É o primeiro imóvel do cliente?').selectOption({ label: 'Sim' })
	return dialogo
}

const MARCOS = { nome: 'Marcos Vieira', cpf: '52998224725', telefone: '83998765432' }

test.describe('B01 · Novo lead', () => {
	test('cadastra, relê a visão geral antes de fechar e avisa onde o lead está', async ({ page }) => {
		const api = await entrarNaB01(page)
		const leiturasAntes = api.leiturasDaVisaoGeral

		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await expect(dialogo.getByLabel('CPF')).toHaveValue('529.982.247-25')
		await expect(dialogo.getByLabel('Telefone (WhatsApp)')).toHaveValue('(83) 9 9876-5432')
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(dialogo).toBeHidden()
		// a linha nova já estava na tela quando o diálogo fechou: a releitura veio antes
		expect(await page.getByRole('link', { name: /Marcos Vieira/ }).isVisible()).toBe(true)
		// sem e-mail, o campo não vai no corpo: a API recusaria a string vazia. O `consentimento` vai só
		// pela API de antes da task 58, que o exige; o diálogo não tem mais a caixa
		expect(api.posts).toEqual([
			{
				nome: 'Marcos Vieira',
				cpf: '52998224725',
				telefone: '83998765432',
				consentimento: true,
				primeiroImovel: true,
			},
		])
		await expect(page.getByText('Lead de Marcos Vieira cadastrado. Ele está em Meus leads.')).toBeVisible()
		expect(api.leiturasDaVisaoGeral).toBeGreaterThan(leiturasAntes)
	})

	test('a origem e a observação, opcionais, vão no cadastro', async ({ page }) => {
		const api = await entrarNaB01(page)

		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await dialogo.getByLabel('Origem (opcional)').selectOption({ label: 'Indicação' })
		await dialogo.getByLabel('Observação (opcional)').fill('  Quer 2 quartos, liga depois das 18h ')
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(dialogo).toBeHidden()
		expect(api.posts).toEqual([
			{
				nome: 'Marcos Vieira',
				cpf: '52998224725',
				telefone: '83998765432',
				consentimento: true,
				origem: 'INDICACAO',
				observacao: 'Quer 2 quartos, liga depois das 18h',
				primeiroImovel: true,
			},
		])
	})

	test('observação acima de 500 caracteres: o erro no campo, e nada vai à API', async ({ page }) => {
		const api = await entrarNaB01(page)

		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		const observacao = dialogo.getByLabel('Observação (opcional)')
		await observacao.fill('x'.repeat(501))
		// sem corte nativo: o que foi colado fica inteiro, e a régua da API é quem diz
		await expect(observacao).toHaveValue('x'.repeat(501))
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(observacao).toHaveAttribute('aria-invalid', 'true')
		await expect(dialogo.getByText('Use até 500 caracteres na observação.')).toBeVisible()
		expect(api.posts).toEqual([])
	})

	test('o que a tela recusa não chega à API', async ({ page }) => {
		const api = await entrarNaB01(page)
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, {
			nome: 'M',
			cpf: '5299822472',
			telefone: '98765432',
			email: 'marcos@gmail',
		})
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(dialogo.getByText('Informe o nome completo.')).toBeVisible()
		await expect(dialogo.getByText('CPF incompleto. Confira os 11 dígitos.')).toBeVisible()
		await expect(dialogo.getByText('Telefone incompleto. Inclua o DDD.')).toBeVisible()
		await expect(dialogo.getByText('Falta o domínio depois do @.')).toBeVisible()
		expect(api.posts).toEqual([])

		// corrigir um campo tira só o erro dele
		await dialogo.getByLabel('Nome completo').fill('Marcos Vieira')
		await expect(dialogo.getByText('Informe o nome completo.')).toBeHidden()
		await expect(dialogo.getByText('CPF incompleto. Confira os 11 dígitos.')).toBeVisible()
	})

	test('CPF da própria carteira: o erro no campo e o caminho até o cliente', async ({ page }) => {
		const api = await entrarNaB01(page)
		api.resposta = { status: 409, corpo: { error: 'CLIENTE_JA_CADASTRADO', clienteId: CLIENTE_EXISTENTE } }
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(dialogo.getByText('Esse CPF já é cliente da sua carteira.')).toBeVisible()
		// a tela do cliente demora a chegar: enquanto isso, o diálogo não fecha nem cadastra
		await page.route(`**/dwhub/clientes/${CLIENTE_EXISTENTE}**`, async rota => {
			await new Promise(resolve => setTimeout(resolve, 2000))
			await rota.continue()
		})
		await dialogo.getByRole('button', { name: 'Abrir o cliente' }).click()
		await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
		await page.keyboard.press('Escape')
		await expect(dialogo).toBeVisible()
		// a rota do cliente compila na primeira ida, no `next dev`
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE_EXISTENTE}$`), { timeout: 30_000 })
	})

	test('CPF de outra carteira: a frase da B14, sem dado do cliente e sem caminho até ele', async ({
		page,
	}) => {
		const api = await entrarNaB01(page)
		api.resposta = { status: 409, corpo: { error: 'CLIENTE_FORA_DA_CARTEIRA' } }
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(
			dialogo.getByText('CPF já cadastrado fora da sua carteira. Fale com o Gerente.'),
		).toBeVisible()
		await expect(dialogo.getByRole('button', { name: 'Abrir o cliente' })).toHaveCount(0)
		// mudar o CPF tira o erro dele
		await dialogo.getByLabel('CPF').fill('')
		await expect(
			dialogo.getByText('CPF já cadastrado fora da sua carteira. Fale com o Gerente.'),
		).toBeHidden()
	})

	test('a API fora do ar: o diálogo fica aberto, com os dados, e diz que nada foi salvo', async ({
		page,
	}) => {
		const api = await entrarNaB01(page)
		api.resposta = 'cair'
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(
			dialogo.getByText('Não foi possível cadastrar o lead. Nada foi salvo — tente de novo.'),
		).toBeVisible()
		await expect(dialogo.getByLabel('Nome completo')).toHaveValue('Marcos Vieira')

		// a segunda tentativa passa, e o erro da primeira some
		api.resposta = { status: 201, corpo: { clienteId: 'c-novo', leadId: 'l-novo' } }
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()
		await expect(dialogo).toBeHidden()
		expect(api.posts).toHaveLength(2)
	})

	/** Decisão de 30/09: o Gerente também cadastra; desde a task 60 o lead fica na fila dele, sem corretor. */
	test('o Gerente cadastra da visão geral dele, e o aviso diz para onde o lead foi', async ({ page }) => {
		const api = await entrarNaB01(page, 'GERENTE')
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await expect(dialogo.getByText('A pessoa entra na fila de leads, sem corretor')).toBeVisible()
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(dialogo).toBeHidden()
		expect(api.posts).toEqual([
			{
				nome: 'Marcos Vieira',
				cpf: '52998224725',
				telefone: '83998765432',
				consentimento: true,
				primeiroImovel: true,
			},
		])
		await expect(
			page.getByText('Lead de Marcos Vieira cadastrado e já na fila de leads, esperando um corretor.'),
		).toBeVisible()
	})

	test('o Gerente sem corretor ativo: o diálogo manda ativar um na Equipe', async ({ page }) => {
		const api = await entrarNaB01(page, 'GERENTE')
		api.resposta = { status: 409, corpo: { error: 'SEM_CORRETOR_ATIVO' } }
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(
			dialogo.getByText(
				'Não há corretor ativo para receber o lead. Ative um corretor na Equipe e tente de novo.',
			),
		).toBeVisible()
	})

	test('o Gerente com CPF já cadastrado: sem falar em carteira, e com o caminho até o cliente', async ({
		page,
	}) => {
		const api = await entrarNaB01(page, 'GERENTE')
		api.resposta = { status: 409, corpo: { error: 'CLIENTE_JA_CADASTRADO', clienteId: CLIENTE_EXISTENTE } }
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(dialogo.getByText('Esse CPF já é cliente.', { exact: true })).toBeVisible()
		await expect(dialogo.getByRole('button', { name: 'Abrir o cliente' })).toBeVisible()
	})

	/**
	 * Task 58: o Serasa saiu do fluxo. O diálogo não tem a caixa da consulta de crédito, e o aviso não
	 * fala de crédito, nem se uma API de antes ainda devolver o resultado da análise.
	 */
	test('sem a caixa da consulta, e o aviso não fala de crédito', async ({ page }) => {
		const api = await entrarNaB01(page)
		api.resposta = { status: 201, corpo: { clienteId: 'c-novo', leadId: 'l-novo', credito: 'BLOQUEADO' } }
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await expect(dialogo.getByText('consulta de crédito', { exact: false })).toHaveCount(0)
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(dialogo).toBeHidden()
		await expect(page.getByText('Lead de Marcos Vieira cadastrado. Ele está em Meus leads.')).toBeVisible()
	})
})

/** Task 58: o "Tentar de novo" da análise de crédito saiu da B02 com o Serasa. */
test.describe('B02 · sem a análise de crédito', () => {
	test('a linha não oferece "Tentar de novo" nem fala de consulta, e libera', async ({ page }) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
		const chamadas: string[] = []
		await page.route(`${API}/**`, async route => {
			const req = route.request()
			if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
			const caminho = new URL(req.url()).pathname
			chamadas.push(`${req.method()} ${caminho}`)
			if (caminho === '/equipe/me')
				return responder(route, 200, { id: 'e2e', nome: 'Marina Souza', papel: 'CORRETOR' })
			if (caminho === '/hub/corretor/visao-geral')
				return responder(route, 200, {
					clientes: { total: 0, novosNoMes: 0 },
					negociacoes: { ativas: 0, aguardandoCaixa: 0 },
					precisaDeVoce: { total: 0, vencendoHoje: 0 },
					fila: [],
				})
			if (caminho === '/hub/corretor/leads')
				return responder(route, 200, {
					contagem: {
						TODOS: 1,
						NOVO: 1,
						CONTATO_PENDENTE: 0,
						CONTATO_REALIZADO: 0,
						EM_AVALIACAO: 0,
						SEM_POSSIBILIDADE: 0,
					},
					leads: [
						{
							id: 'l-1',
							clienteId: 'c-1',
							cliente: 'Letícia Prado',
							cpf: '•••.533.•••-••',
							motivoDoBloqueio: null,
							esperandoDesdeEm: new Date().toISOString(),
							estado: 'NOVO',
							podeLiberar: true,
							proximoContato: 'CONTATO_PENDENTE',
							origem: null,
							observacao: null,
						},
					],
				})
			return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
		})
		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()
		await expect(page).toHaveURL(/\/dwhub$/)
		await page.goto('/dwhub/leads')

		await expect(page.getByText('Letícia Prado')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(0)
		await expect(page.getByText('Consulta de crédito', { exact: false })).toHaveCount(0)
		// o lead NOVO tem o contato como ação principal (L-3): o Liberar está no menu ⋯ da linha
		await page.getByRole('button', { name: 'Mais ações para Letícia Prado' }).click()
		await expect(page.getByRole('menuitem', { name: 'Liberar' })).toBeVisible()
		expect(chamadas.filter(c => c.endsWith('/credito'))).toEqual([])
	})
})

/**
 * Re-review da #183. O lead em atendimento sem jornada não tem "Liberar" nem "Registrar": o nome leva ao
 * cliente. E a recusa de linha velha (`NADA_A_LIBERAR`) relê a B02 e fecha a B03, em vez de mandar
 * "atualizar a página" com o diálogo aberto e o Liberar habilitado.
 */
test.describe('B02 · o nome leva ao cliente, e a recusa relê a fila', () => {
	// Com `podeEncerrar` a linha, sem o Liberar, ainda tem o ⋯ (com o Encerrar); sem ele, a linha fica sem ação nenhuma e
	// sem ⋯, e o foco do diálogo cai na região da lista (C-14).
	for (const podeEncerrar of [false, true]) {
		test(`liberar sem o que liberar fecha o diálogo, relê e o botão some (${podeEncerrar ? 'com' : 'sem'} Encerrar no menu)`, async ({
			page,
		}) => {
			await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
			let leituras = 0
			const lead = {
				id: 'l-1',
				clienteId: 'c-1',
				cliente: 'Letícia Prado',
				cpf: '•••.533.•••-••',
				motivoDoBloqueio: null,
				esperandoDesdeEm: new Date().toISOString(),
				estado: 'EM_AVALIACAO',
				podeEncerrar,
				proximoContato: null,
				origem: null,
				observacao: null,
			}
			await page.route(`${API}/**`, async route => {
				const req = route.request()
				if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
				const caminho = new URL(req.url()).pathname
				if (caminho === '/equipe/me')
					return responder(route, 200, { id: 'e2e', nome: 'Marina Souza', papel: 'CORRETOR' })
				if (caminho === '/hub/corretor/visao-geral')
					return responder(route, 200, {
						clientes: { total: 0, novosNoMes: 0 },
						negociacoes: { ativas: 0, aguardandoCaixa: 0 },
						precisaDeVoce: { total: 0, vencendoHoje: 0 },
						fila: [],
					})
				if (caminho === '/hub/corretor/leads') {
					leituras++
					// a primeira leitura é a de antes (o Liberar ainda à vista); a releitura já é a da API nova
					return responder(route, 200, {
						contagem: {
							TODOS: 1,
							NOVO: 0,
							CONTATO_PENDENTE: 0,
							CONTATO_REALIZADO: 0,
							EM_AVALIACAO: 1,
							SEM_POSSIBILIDADE: 0,
						},
						leads: [{ ...lead, podeLiberar: leituras === 1 }],
					})
				}
				if (caminho === '/leads/l-1/liberacao')
					return responder(route, 409, { error: 'NADA_A_LIBERAR', message: 'NADA_A_LIBERAR' })
				return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
			})
			await page.goto('/dwhub/login')
			await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
			await page.getByLabel('Senha').fill('senha-correta-123')
			await page.getByRole('button', { name: /^Entrar$/ }).click()
			await expect(page).toHaveURL(/\/dwhub$/)
			await page.goto('/dwhub/leads')

			await expect(page.getByRole('link', { name: 'Letícia Prado' })).toHaveAttribute(
				'href',
				'/dwhub/clientes/c-1',
			)
			await page.getByRole('button', { name: 'Liberar', exact: true }).click()
			const dialogo = page.getByRole('dialog')
			await dialogo.getByLabel('Motivo da liberação (obrigatório)').fill('Cliente pediu para seguir')
			await dialogo.getByRole('button', { name: 'Liberar continuação' }).click()

			await expect(dialogo).toBeHidden()
			await expect(page.getByText('Este cliente não tem bloqueio a liberar.')).toBeVisible()
			await expect(page.getByRole('button', { name: 'Liberar', exact: true })).toHaveCount(0)
			const maisAcoes = page.getByRole('button', { name: 'Mais ações para Letícia Prado' })
			if (podeEncerrar) {
				// o Liberar era a ação principal: o foco volta ao ⋯ que a linha ainda tem. A ausência só vale com o menu aberto
				await expect(maisAcoes).toBeFocused()
				await maisAcoes.click()
				await expect(page.getByRole('menuitem', { name: 'Encerrar' })).toBeVisible()
				await expect(page.getByRole('menuitem', { name: 'Liberar', exact: true })).toHaveCount(0)
			} else {
				// sem ação nenhuma a linha não tem ⋯ (nenhum menu pode esconder o Liberar), e o foco fica na região da lista
				await expect(maisAcoes).toHaveCount(0)
				await expect(page.getByRole('menuitem')).toHaveCount(0)
				await expect(page.locator('.dwhub-fila-de-leads')).toBeFocused()
			}
			expect(leituras).toBeGreaterThanOrEqual(2)
		})
	}
})
