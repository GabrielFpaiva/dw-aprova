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
		if (caminho === '/hub/gerente/visao-geral') {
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
	campos: { nome: string; cpf: string; telefone: string; email?: string; semAutorizacao?: boolean },
) {
	const dialogo = page.getByRole('dialog', { name: 'Novo lead' })
	await dialogo.getByLabel('Nome completo').fill(campos.nome)
	await dialogo.getByLabel('CPF').pressSequentially(campos.cpf)
	await dialogo.getByLabel('Telefone (WhatsApp)').pressSequentially(campos.telefone)
	if (campos.email) await dialogo.getByLabel('E-mail (opcional)').fill(campos.email)
	if (!campos.semAutorizacao)
		await dialogo.getByText('O cliente autorizou a consulta de crédito', { exact: true }).click()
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
		// sem e-mail, o campo não vai no corpo: a API recusaria a string vazia
		expect(api.posts).toEqual([
			{ nome: 'Marcos Vieira', cpf: '52998224725', telefone: '83998765432', consentimento: true },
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
			semAutorizacao: true,
		})
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()
		await expect(dialogo.getByText('Confirme que o cliente autorizou a consulta de crédito.')).toBeVisible()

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

	/** Decisão de 30/09: o Gerente também cadastra, e o lead vai para o corretor com menos clientes (B14). */
	test('o Gerente cadastra da visão geral dele, e o aviso diz para onde o lead foi', async ({ page }) => {
		const api = await entrarNaB01(page, 'GERENTE')
		await page.getByRole('button', { name: 'Novo lead' }).click()
		const dialogo = await preencher(page, MARCOS)
		await expect(dialogo.getByText('A pessoa vai para o corretor com menos clientes')).toBeVisible()
		await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

		await expect(dialogo).toBeHidden()
		expect(api.posts).toEqual([
			{ nome: 'Marcos Vieira', cpf: '52998224725', telefone: '83998765432', consentimento: true },
		])
		await expect(
			page.getByText('Lead de Marcos Vieira cadastrado e já na carteira do corretor com menos clientes.'),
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

	/** A análise de crédito automática (decisão de 30/09): o aviso diz o que ela deu. */
	for (const [credito, aviso] of [
		['LIBERADO', 'Lead de Marcos Vieira cadastrado, com o crédito aprovado: já pode negociar.'],
		['BLOQUEADO', 'Lead de Marcos Vieira cadastrado, com o crédito reprovado. Ele está em Meus leads.'],
		[
			'PENDENTE',
			'Lead de Marcos Vieira cadastrado. A análise de crédito não respondeu: tente de novo em Meus leads.',
		],
	] as const) {
		test(`a análise de crédito ${credito} aparece no aviso`, async ({ page }) => {
			const api = await entrarNaB01(page)
			api.resposta = { status: 201, corpo: { clienteId: 'c-novo', leadId: 'l-novo', credito } }
			await page.getByRole('button', { name: 'Novo lead' }).click()
			const dialogo = await preencher(page, MARCOS)
			await dialogo.getByRole('button', { name: 'Cadastrar lead' }).click()

			await expect(dialogo).toBeHidden()
			await expect(page.getByText(aviso)).toBeVisible()
		})
	}
})

/** O "Tentar de novo" da B02 (task 18): a consulta que ficou sem resposta no cadastro. */
test.describe('B02 · Tentar de novo a análise de crédito', () => {
	async function naB02(page: Page, respostas: { status: number; corpo: unknown }[]) {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
		const estado = { tentativas: 0, pendente: true }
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
				const contagem = {
					TODOS: 1,
					NOVO: 1,
					CONTATO_PENDENTE: 0,
					CONTATO_REALIZADO: 0,
					EM_AVALIACAO: 0,
					SEM_POSSIBILIDADE: 0,
				}
				return responder(route, 200, {
					contagem,
					leads: [
						{
							id: 'l-1',
							clienteId: 'c-1',
							cliente: 'Letícia Prado',
							cpf: '•••.533.•••-••',
							motivoDoBloqueio: estado.pendente ? null : 'Crédito reprovado na consulta',
							esperandoDesdeEm: new Date().toISOString(),
							estado: 'NOVO',
							podeLiberar: !estado.pendente,
							proximoContato: 'CONTATO_PENDENTE',
							creditoPendente: estado.pendente,
						},
					],
				})
			}
			if (caminho === '/leads/l-1/credito' && req.method() === 'POST') {
				const resposta = respostas[estado.tentativas++] ?? { status: 500, corpo: {} }
				// o bureau desligado: a leitura seguinte já oferece a liberação
				if ((resposta.corpo as { error?: string }).error === 'BUREAU_NAO_CONFIGURADO') estado.pendente = false
				if (resposta.status === 200 && (resposta.corpo as { credito: string }).credito === 'BLOQUEADO')
					estado.pendente = false
				return responder(route, resposta.status, resposta.corpo)
			}
			return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
		})
		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()
		await expect(page).toHaveURL(/\/dwhub$/)
		await page.goto('/dwhub/leads')
		await expect(page.getByText('Consulta de crédito pendente')).toBeVisible()
		return estado
	}

	test('pendente de novo avisa quando sai a próxima; reprovado mostra o motivo e libera', async ({
		page,
	}) => {
		const estado = await naB02(page, [
			{ status: 200, corpo: { credito: 'PENDENTE' } },
			{ status: 200, corpo: { credito: 'BLOQUEADO' } },
		])
		// pendente: a liberação espera a consulta
		await expect(page.getByRole('button', { name: 'Liberar' })).toHaveCount(0)

		await page.getByRole('button', { name: 'Tentar de novo' }).click()
		await expect(page.getByText('A consulta ainda não respondeu.', { exact: false })).toBeVisible()

		await page.getByRole('button', { name: 'Tentar de novo' }).click()
		await expect(page.getByText('Crédito reprovado: o lead segue na fila.')).toBeVisible()
		await expect(page.getByText('Crédito reprovado na consulta')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Liberar' })).toBeVisible()
		expect(estado.tentativas).toBe(2)
	})

	test('sem o bureau ligado, a recusa manda liberar com o motivo', async ({ page }) => {
		await naB02(page, [{ status: 409, corpo: { error: 'BUREAU_NAO_CONFIGURADO' } }])

		await page.getByRole('button', { name: 'Tentar de novo' }).click()
		await expect(
			page.getByText('A consulta de crédito foi desligada. Libere o lead com o motivo.'),
		).toBeVisible()
		await expect(page.getByRole('button', { name: 'Liberar' })).toBeVisible()
	})
})
