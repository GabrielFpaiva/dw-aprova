import { expect, type Page, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 04 · Bugs de navegação do Hub: a linha clicável da `Tabela` e o corretor no detalhe do
 * empreendimento.
 *
 * `packages/api` não roda aqui: `GET /equipe/me` e as leituras de cada tela são mockados, pelo
 * mesmo motivo de `sair.spec.ts` (sem a leitura, a `EstadoDaTela` desenha um estado de erro e o
 * teste passaria contra a tela errada).
 */

const EMPREENDIMENTO = '11111111-1111-4111-8111-111111111111'
const OUTRO_EMPREENDIMENTO = '22222222-2222-4222-8222-222222222222'
const CLIENTE = '33333333-3333-4333-8333-333333333333'

function json(page: Page, caminho: string | RegExp, corpo: unknown) {
	return page.route(caminho, route =>
		route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) }),
	)
}

async function entrar(page: Page, papel: 'GERENTE' | 'CORRETOR') {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await json(page, '**/equipe/me', { id: 'e2e', nome: 'Ana Lima', papel })
	// a raiz do Hub de cada papel: vazia, só para o login terminar numa tela carregada
	await page.route(/\/hub\/(dono|corretor)\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

async function mockEstoque(page: Page) {
	await json(page, /\/hub\/admin\/imoveis$/, {
		empreendimentos: [
			{ id: EMPREENDIMENTO, nome: 'Reserva do Vale', valor: '281000.00', capa: null, publicado: true },
			{ id: OUTRO_EMPREENDIMENTO, nome: 'Jardim das Águas', valor: null, capa: null, publicado: true },
		],
	})
}

/** O que `GET /hub/admin/equipe` devolve: uma pessoa, sem ações na linha. */
const EQUIPE = {
	indicadores: {
		corretoresAtivos: 1,
		corretoresSemLeadNaSemana: 0,
		correspondentesAtivos: 0,
		cargaMediaDoCorrespondente: 0,
		convitesPendentes: 0,
		conviteMaisAntigoEm: null,
	},
	contagem: {
		TODOS: 1,
		CORRETORES: 1,
		CORRESPONDENTES: 0,
		ADMINISTRADORES: 0,
		FINANCEIRO: 0,
		DESATIVADOS: 0,
	},
	pessoas: [
		{
			id: 'p1',
			nome: 'Carla Dias',
			email: 'carla@dwaprova.com.br',
			papel: 'CORRETOR',
			carga: 3,
			ultimaAtividadeEm: null,
			situacao: 'ATIVO',
			acoes: [],
		},
	],
}

/** Task 93 (reunião de 08/10): a B10 lista os empreendimentos, e o cliente escolhe só a preferência de andar. */
test.describe('Corretor no estoque', () => {
	test('a B10 mostra cada empreendimento com o valor do prédio, só para consulta', async ({ page }) => {
		await entrar(page, 'CORRETOR')
		await mockEstoque(page)

		await page.goto('/dwhub/imoveis')
		await expect(page.getByRole('article', { name: 'Reserva do Vale' })).toContainText('R$ 281.000')
		await expect(page.getByRole('article', { name: 'Jardim das Águas' })).toContainText('Valor a informar')
		// sem cliente escolhido, nada que escreve: nem a preferência, nem a ação do cartão
		await expect(page.getByLabel('Preferência de andar')).toHaveCount(0)
		await expect(page.getByRole('button', { name: 'Registrar interesse' })).toHaveCount(0)
	})

	test('a página de um empreendimento, para o corretor, é o estoque, sem cair em sem-permissão', async ({
		page,
	}) => {
		await entrar(page, 'CORRETOR')
		await mockEstoque(page)

		await page.goto(`/dwhub/imoveis/${EMPREENDIMENTO}`)
		await expect(page.getByRole('heading', { name: 'Imóveis' })).toBeVisible()
		await expect(page).not.toHaveURL(/sem-permissao/)
	})

	test('a busca recorta pelo nome do empreendimento', async ({ page }) => {
		await entrar(page, 'CORRETOR')
		await mockEstoque(page)

		await page.goto('/dwhub/imoveis')
		await page.getByPlaceholder('Buscar empreendimento').fill('jardim')
		await expect(page.getByRole('article', { name: 'Jardim das Águas' })).toBeVisible()
		await expect(page.getByRole('article', { name: 'Reserva do Vale' })).toHaveCount(0)
	})
})

test.describe('Linha clicável da Tabela', () => {
	test('no Grupo A, clicar no espaço vazio da linha abre o registro', async ({ page }) => {
		await entrar(page, 'GERENTE')
		await json(page, /\/hub\/admin\/clientes(\?.*)?$/, {
			contagem: { TODOS: 1, EM_NEGOCIACAO: 0, FINANCIAMENTO: 0, CONTRATO_ASSINADO: 0, SEM_NEGOCIACAO: 1 },
			clientes: [
				{
					id: CLIENTE,
					nome: 'Bruno Sales',
					cpf: '123.456.789-00',
					unidade: null,
					corretor: 'Ana Lima',
					correspondente: null,
					atualizadoEm: new Date().toISOString(),
					etapa: 'SEM_NEGOCIACAO',
				},
			],
		})

		await page.goto('/dwhub/clientes')
		const linha = page.locator('.dwhub-tabela-linha', { hasText: 'Bruno Sales' })
		await expect(linha).toHaveCSS('cursor', 'pointer')
		// o nome continua um link de verdade: Ctrl/Cmd+clique e "abrir em nova aba" são dele
		await expect(linha.getByRole('link', { name: 'Bruno Sales' })).toHaveAttribute(
			'href',
			`/dwhub/clientes/${CLIENTE}`,
		)

		await linha.getByText('123.456.789-00').click()

		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
	})

	test('no Grupo A, Tab chega ao link da linha e Enter abre', async ({ page }) => {
		await entrar(page, 'GERENTE')
		await json(page, /\/hub\/admin\/clientes(\?.*)?$/, {
			contagem: { TODOS: 1, EM_NEGOCIACAO: 0, FINANCIAMENTO: 0, CONTRATO_ASSINADO: 0, SEM_NEGOCIACAO: 1 },
			clientes: [
				{
					id: CLIENTE,
					nome: 'Bruno Sales',
					cpf: '123.456.789-00',
					unidade: null,
					corretor: 'Ana Lima',
					correspondente: null,
					atualizadoEm: new Date().toISOString(),
					etapa: 'SEM_NEGOCIACAO',
				},
			],
		})

		await page.goto('/dwhub/clientes')
		await page.getByRole('link', { name: 'Bruno Sales' }).focus()
		await page.keyboard.press('Enter')

		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
	})

	test('no Grupo B, a linha não promete clique nem navega', async ({ page }) => {
		await entrar(page, 'GERENTE')
		await json(page, /\/hub\/admin\/equipe(\?.*)?$/, EQUIPE)

		await page.goto('/dwhub/equipe')
		const linha = page.locator('.dwhub-tabela-linha', { hasText: 'Carla Dias' })
		await expect(linha).not.toHaveAttribute('data-clicavel', /.*/)
		await expect(linha).toHaveCSS('cursor', 'auto')

		await linha.getByText('carla@dwaprova.com.br').click()

		await expect(page).toHaveURL(/\/dwhub\/equipe$/)
	})

	/** Era uma âncora `#convidar` para lugar nenhum; desde a #101 abre o convite (D03.3). */
	test('"Convidar usuário" do painel abre o diálogo de convite', async ({ page }) => {
		await entrar(page, 'GERENTE')
		await json(page, /\/hub\/admin\/equipe(\?.*)?$/, EQUIPE)

		await page.goto('/dwhub/equipe')
		// O mesmo nome da ação da navbar (P2 do N4: eram "Convidar pessoa" e "Convidar usuário").
		await page
			.getByRole('region', { name: 'Pessoas' })
			.getByRole('button', { name: 'Convidar usuário' })
			.click()

		await expect(page.getByRole('dialog', { name: 'Convidar usuário' })).toBeVisible()
		await expect(page).toHaveURL(/\/dwhub\/equipe$/)
	})

	/** Alterações de 06/10: o convite de corretor pede só nome e e-mail; o resto o corretor informa ao aceitar. */
	test('o convite de corretor pede só nome, e-mail e perfil, e manda só isso à API', async ({ page }) => {
		await entrar(page, 'GERENTE')
		await json(page, /\/hub\/admin\/equipe(\?.*)?$/, EQUIPE)
		let corpo: unknown = null
		await page.route('**/equipe/convites', route => {
			corpo = route.request().postDataJSON()
			return route.fulfill({
				status: 201,
				contentType: 'application/json',
				body: JSON.stringify({ id: 'c1', token: 't', expiraEm: new Date().toISOString() }),
			})
		})

		await page.goto('/dwhub/equipe')
		await page
			.getByRole('region', { name: 'Pessoas' })
			.getByRole('button', { name: 'Convidar usuário' })
			.click()
		const dialogo = page.getByRole('dialog', { name: 'Convidar usuário' })
		await dialogo.getByLabel('Nome').fill('Ana Souza')
		await dialogo.getByLabel('E-mail').fill('ana.souza@dwimoveisjp.com.br')
		await dialogo.getByLabel('Perfil').selectOption('CORRETOR')
		await expect(dialogo.getByLabel('CRECI')).toHaveCount(0)
		await expect(dialogo.getByLabel('CPF')).toHaveCount(0)
		await dialogo.getByRole('button', { name: 'Enviar convite' }).click()

		await expect(dialogo).toBeHidden()
		expect(corpo).toEqual({ nome: 'Ana Souza', email: 'ana.souza@dwimoveisjp.com.br', papel: 'CORRETOR' })
	})
})
