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

const unidades = (id: string, nome: string) => ({
	empreendimento: { id, nome, publicado: true },
	contagem: { TODAS: 1, DISPONIVEL: 1, EM_NEGOCIACAO: 0, RESERVADA: 0, VENDIDA: 0, BLOQUEADA: 0 },
	unidades: [
		{
			id: '44444444-4444-4444-8444-444444444444',
			bloco: 'T2',
			numero: '704',
			andar: 7,
			quartos: 2,
			metragem: '78',
			valor: '342000',
			estado: 'DISPONIVEL',
			// a API manda a ação que a unidade admite; a tela do corretor é que não oferece
			acao: 'BLOQUEAR',
		},
	],
})

async function mockEstoque(page: Page) {
	await json(page, /\/hub\/admin\/imoveis$/, {
		empreendimentos: [
			{ id: EMPREENDIMENTO, nome: 'Reserva do Vale', disponiveis: 1, capa: null, publicado: true },
			{ id: OUTRO_EMPREENDIMENTO, nome: 'Jardim das Águas', disponiveis: 1, capa: null, publicado: true },
		],
	})
	await page.route(/\/hub\/admin\/imoveis\/[0-9a-f-]+(\?.*)?$/, route => {
		const outro = route.request().url().includes(OUTRO_EMPREENDIMENTO)
		return route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify(
				outro
					? unidades(OUTRO_EMPREENDIMENTO, 'Jardim das Águas')
					: unidades(EMPREENDIMENTO, 'Reserva do Vale'),
			),
		})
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
	contagem: { TODOS: 1, CORRETORES: 1, CORRESPONDENTES: 0, ADMINISTRADORES: 0, DESATIVADOS: 0 },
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

test.describe('Corretor no estoque', () => {
	test('"Ver detalhes" abre as unidades, sem cair em sem-permissão', async ({ page }) => {
		await entrar(page, 'CORRETOR')
		await mockEstoque(page)

		await page.goto('/dwhub/imoveis')
		await page.getByRole('button', { name: 'Ver detalhes' }).click()

		await expect(page).toHaveURL(new RegExp(`/dwhub/imoveis/${EMPREENDIMENTO}`))
		await expect(page.getByRole('heading', { name: 'Reserva do Vale' })).toBeVisible()
		await expect(page).not.toHaveURL(/sem-permissao/)
	})

	test('na tela de unidades, o corretor não vê nada que escreve no estoque', async ({ page }) => {
		await entrar(page, 'CORRETOR')
		await mockEstoque(page)

		await page.goto(`/dwhub/imoveis/${EMPREENDIMENTO}`)
		await expect(page.getByText('T2 · 704')).toBeVisible()

		for (const rotulo of [
			'Editar',
			'Ocultar do app',
			'Publicar no app',
			'Nova unidade',
			'Bloquear',
			'Desbloquear',
		])
			await expect(page.getByRole('button', { name: rotulo, exact: true })).toHaveCount(0)
		// o nome da unidade leva à edição, que é só do Gerente
		await expect(page.getByRole('button', { name: 'T2 · 704' })).toHaveCount(0)
		await expect(page.getByRole('link', { name: 'T2 · 704' })).toHaveCount(0)
	})

	test('o seletor troca de empreendimento e a lista recarrega', async ({ page }) => {
		await entrar(page, 'CORRETOR')
		await mockEstoque(page)

		await page.goto('/dwhub/imoveis')
		const seletor = page.locator('[data-slot="seletor"]')
		await expect(seletor).toHaveText('Reserva do Vale')

		await seletor.click()
		await page.getByRole('option', { name: /^Jardim das Águas/ }).click()

		await expect(seletor).toHaveText('Jardim das Águas')
		await expect(page.getByText('T2 · 704')).toBeVisible()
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

	/** Task 64: o convite de corretor pede CRECI, WhatsApp e CPF, e manda os três sem máscara. */
	test('o convite de corretor pede CRECI, WhatsApp e CPF e os manda à API', async ({ page }) => {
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
		await expect(dialogo.getByLabel('CRECI')).toHaveCount(0)
		await dialogo.getByLabel('Perfil').selectOption('CORRETOR')
		const enviar = dialogo.getByRole('button', { name: 'Enviar convite' })
		await expect(enviar).toBeDisabled()

		await dialogo.getByLabel('CRECI').fill('creci-pb 12345-f')
		await dialogo.getByLabel('WhatsApp').fill('83999124477')
		await dialogo.getByLabel('CPF').fill('52998224726')
		await expect(dialogo.getByText('CPF inválido. Confira os números.')).toBeVisible()
		await expect(enviar).toBeDisabled()
		await dialogo.getByLabel('CPF').fill('52998224725')
		await expect(dialogo.getByLabel('WhatsApp')).toHaveValue('(83) 9 9912-4477')
		await enviar.click()

		await expect(dialogo).toBeHidden()
		expect(corpo).toEqual({
			nome: 'Ana Souza',
			email: 'ana.souza@dwimoveisjp.com.br',
			papel: 'CORRETOR',
			creci: 'CRECI-PB 12345-F',
			whatsapp: '83999124477',
			cpf: '52998224725',
		})
	})
})
