import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 62 · A triagem do lead e a delegação ao correspondente. O Gerente tria, delega e retoma na A02; o
 * correspondente tria o que recebeu num painel da C01. `packages/api` não roda aqui: a API é falsa.
 */

const API = 'http://localhost:3101'
const RODRIGO = '66666666-6666-4666-8666-666666666666'
const CLIENTE = '33333333-3333-4333-8333-333333333333'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const horasAtras = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString()

interface LinhaDaFila {
	triagem: string | null
	triagemDescricao: string | null
	triagemDelegadaA: { id: string; nome: string } | null
}

const linhaDoCliente = (extra: Partial<LinhaDaFila> = {}) => ({
	id: 'l1',
	clienteId: CLIENTE,
	cliente: 'Ana Paula Moreira',
	cpf: '•••.318.•••-••',
	corretor: 'Camila Rocha',
	motivoDoBloqueio: null,
	esperandoDesdeEm: horasAtras(30),
	estado: 'NOVO',
	vencendoOPrazo: false,
	origem: null,
	telefone: '83988887777',
	triagem: null,
	triagemDescricao: null,
	triagemDelegadaA: null,
	...extra,
})

const daCaptura = {
	id: 'l2',
	clienteId: null,
	cliente: 'Carla da Captura',
	cpf: null,
	corretor: null,
	motivoDoBloqueio: null,
	esperandoDesdeEm: horasAtras(2),
	estado: 'NOVO',
	vencendoOPrazo: false,
	origem: 'INSTAGRAM',
	telefone: '83999990000',
	triagem: null,
	triagemDescricao: null,
	triagemDelegadaA: null,
}

const fila = (
	linha: ReturnType<typeof linhaDoCliente>,
	correspondentes = [{ id: RODRIGO, nome: 'Rodrigo Caldas' }],
) => ({
	indicadores: {
		naFila: 2,
		novosNaSemana: 2,
		contatoPendente: 0,
		vencendoOPrazo: 0,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: 0,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 2, NOVO: 2, CONTATO_PENDENTE: 0, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	corretores: [],
	correspondentes,
	leads: [linha, daCaptura],
})

async function entrar(page: Page, papel: 'GERENTE' | 'CORRESPONDENTE') {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'e2e', nome: 'Gabriel Paiva', papel }))
	await page.route(/\/hub\/(dono|correspondente)\/visao-geral$/, route =>
		route.fulfill({ status: 500, body: '' }),
	)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const linhaDe = (page: Page, nome: string) => page.locator('.dwhub-tabela-linha').filter({ hasText: nome })

test('o Gerente tria o lead: "Outro" pede a descrição, e a linha volta com o selo', async ({ page }) => {
	await entrar(page, 'GERENTE')
	let atual = linhaDoCliente()
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => json(route, fila(atual)))
	const corpos: unknown[] = []
	await page.route(`${API}/leads/l1/triagem`, route => {
		corpos.push(route.request().postDataJSON())
		atual = linhaDoCliente({ triagem: 'OUTRO', triagemDescricao: 'Mora em outra cidade' })
		return json(route, { triagem: 'OUTRO', triagemDescricao: 'Mora em outra cidade', triadaEm: new Date() })
	})
	await page.goto('/dwhub/leads')

	const linha = linhaDe(page, 'Ana Paula Moreira')
	await expect(linha).toContainText('Não triado')
	await linha.getByRole('button', { name: 'Triar' }).click()

	const dialogo = page.getByRole('dialog')
	// o subtítulo traz o WhatsApp, e o CPF inteiro tem linha própria quando a API o manda (task 94)
	await expect(dialogo).toContainText('Ana Paula Moreira · WhatsApp (83) 9 8888-7777')
	await dialogo.getByLabel('Resultado').selectOption('OUTRO')
	await expect(dialogo.getByRole('button', { name: 'Salvar triagem' })).toBeDisabled()
	await dialogo.getByLabel(/Descrição/).fill('Mora em outra cidade')
	await dialogo.getByRole('button', { name: 'Salvar triagem' }).click()

	await expect(dialogo).toHaveCount(0)
	expect(corpos).toEqual([{ triagem: 'OUTRO', descricao: 'Mora em outra cidade' }])
	await expect(linha).toContainText('Outro')
	await expect(linha).not.toContainText('Não triado')
})

test('o lead da captura mostra o WhatsApp junto do nome', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => json(route, fila(linhaDoCliente())))
	await page.goto('/dwhub/leads')

	await expect(linhaDe(page, 'Carla da Captura').getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
		'href',
		'https://wa.me/5583999990000',
	)
})

test('o Gerente delega a um correspondente e retoma; o "Retomar" velho relê e explica', async ({ page }) => {
	await entrar(page, 'GERENTE')
	let atual = linhaDoCliente()
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => json(route, fila(atual)))
	const pedidos: { metodo: string; corpo: unknown }[] = []
	let retomadas = 0
	await page.route(`${API}/leads/l1/triagem/delegacao`, route => {
		const metodo = route.request().method()
		pedidos.push({ metodo, corpo: route.request().postDataJSON() })
		if (metodo === 'PUT') {
			atual = linhaDoCliente({ triagemDelegadaA: { id: RODRIGO, nome: 'Rodrigo Caldas' } })
			return json(route, {
				correspondenteId: RODRIGO,
				correspondente: 'Rodrigo Caldas',
				delegadaEm: new Date(),
			})
		}
		retomadas++
		// a segunda: o correspondente triou antes, e a delegação já tinha acabado
		if (retomadas > 1) return json(route, { error: 'TRIAGEM_NAO_DELEGADA' }, 409)
		atual = linhaDoCliente()
		return json(route, { correspondenteId: RODRIGO })
	})
	await page.goto('/dwhub/leads')

	const linha = linhaDe(page, 'Ana Paula Moreira')
	await linha.getByRole('button', { name: 'Delegar' }).click()
	const dialogo = page.getByRole('dialog')
	await dialogo.getByLabel('Correspondente').selectOption(RODRIGO)
	await dialogo.getByRole('button', { name: 'Delegar' }).click()
	await expect(dialogo).toHaveCount(0)
	expect(pedidos[0]).toEqual({ metodo: 'PUT', corpo: { correspondenteId: RODRIGO } })
	await expect(linha).toContainText('com Rodrigo Caldas')

	await linha.getByRole('button', { name: 'Retomar' }).click()
	await expect(linha).not.toContainText('com Rodrigo Caldas')
	expect(pedidos[1]?.metodo).toBe('DELETE')

	// a tela velha: a linha ainda diz "com Rodrigo", mas ele já triou
	atual = linhaDoCliente({ triagemDelegadaA: { id: RODRIGO, nome: 'Rodrigo Caldas' } })
	await page.reload()
	await expect(linha).toContainText('com Rodrigo Caldas')
	atual = linhaDoCliente({ triagem: 'NOME_SUJO' })
	await linha.getByRole('button', { name: 'Retomar' }).click()
	await expect(page.locator('.dwhub-erro-flutuante')).toContainText(
		'A triagem já não estava delegada. A lista foi atualizada.',
	)
	await expect(linha).toContainText('Com restrição')
})

test('sem correspondente ativo, o "Delegar" diz o que fazer em vez de oferecer uma lista vazia', async ({
	page,
}) => {
	await entrar(page, 'GERENTE')
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => json(route, fila(linhaDoCliente(), [])))
	await page.goto('/dwhub/leads')

	await linhaDe(page, 'Ana Paula Moreira').getByRole('button', { name: 'Delegar' }).click()
	await expect(page.getByRole('dialog')).toContainText('Nenhum correspondente ativo')
	await expect(page.getByRole('dialog').getByRole('button', { name: 'Delegar' })).toBeDisabled()
})

test('com a API de antes da triagem, a A02 não oferece triar nem delegar', async ({ page }) => {
	await entrar(page, 'GERENTE')
	const { correspondentes: _, ...semTriagem } = fila(linhaDoCliente())
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => json(route, semTriagem))
	await page.goto('/dwhub/leads')

	await expect(linhaDe(page, 'Ana Paula Moreira')).toContainText('Não triado')
	await expect(page.getByRole('button', { name: /^(Triar|Delegar)$/ })).toHaveCount(0)
})

test('o correspondente tria o lead delegado na C01, e a linha sai', async ({ page }) => {
	await entrar(page, 'CORRESPONDENTE')
	await page.route(new RegExp(`^${API}/hub/correspondente/visao-geral`), route =>
		json(route, {
			empreendimentos: [],
			indicadores: {
				esperamVoce: { simular: 0, enviar: 0 },
				emAnalise: { total: 0, maisAntigoDesdeEm: null },
				pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
			},
			total: 0,
			processos: [],
		}),
	)
	let triado = false
	await page.route(`${API}/hub/correspondente/triagens`, route =>
		json(route, {
			leads: triado
				? []
				: [
						{
							id: 'l2',
							nome: 'Carla da Captura',
							cpf: null,
							telefone: '83999990000',
							origem: 'INSTAGRAM',
							delegadaEm: horasAtras(26),
							triagem: null,
						},
					],
		}),
	)
	const corpos: unknown[] = []
	await page.route(`${API}/leads/l2/triagem`, route => {
		corpos.push(route.request().postDataJSON())
		triado = true
		return json(route, { triagem: 'NOME_LIMPO', triagemDescricao: null, triadaEm: new Date() })
	})
	await page.goto('/dwhub')

	await expect(page.getByText('Leads para triar')).toBeVisible()
	const linha = linhaDe(page, 'Carla da Captura')
	await expect(linha).toContainText('Instagram')
	await expect(linha.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
		'href',
		'https://wa.me/5583999990000',
	)

	await linha.getByRole('button', { name: 'Triar' }).click()
	await page.getByRole('dialog').getByLabel('Resultado').selectOption('NOME_LIMPO')
	await page.getByRole('dialog').getByRole('button', { name: 'Salvar triagem' }).click()

	await expect(page.getByRole('dialog')).toHaveCount(0)
	expect(corpos).toEqual([{ triagem: 'NOME_LIMPO', descricao: null }])
	await expect(page.getByText('Leads para triar')).toHaveCount(0)
})
