import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 63 · O Gerente envia o lead a um corretor, que tem 5 minutos para aceitar. A A02 oferece
 * "Enviar"/"Redistribuir" e mostra o envio aguardando; a B02 do corretor mostra os envios com "Aceitar" e
 * "Recusar", e tira da tela o que expira.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const MARCIA = '11111111-1111-4111-8111-111111111111'
const RAFAEL = '22222222-2222-4222-8222-222222222222'
const CLIENTE = '33333333-3333-4333-8333-333333333333'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const daquiA = (ms: number) => new Date(Date.now() + ms).toISOString()

const LEAD = {
	id: 'l1',
	clienteId: CLIENTE,
	cliente: 'Ana Paula Moreira',
	cpf: '•••.318.•••-••',
	corretor: null,
	corretorId: null,
	motivoDoBloqueio: null,
	esperandoDesdeEm: daquiA(-2 * 60 * 60 * 1000),
	estado: 'NOVO',
	vencendoOPrazo: false,
	origem: null,
	envio: null,
	podeEnviar: true,
}

const fila = (lead: object) => ({
	indicadores: {
		naFila: 1,
		novosNaSemana: 1,
		contatoPendente: 0,
		vencendoOPrazo: 0,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: 0,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 1, NOVO: 1, CONTATO_PENDENTE: 0, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	corretores: [
		{ id: MARCIA, nome: 'Márcia Souza' },
		{ id: RAFAEL, nome: 'Rafael Lima' },
	],
	leads: [lead],
	paraEnviar: [
		{ id: MARCIA, nome: 'Márcia Souza', email: 'marcia@dwimoveisjp.com.br' },
		{ id: RAFAEL, nome: 'Rafael Lima', email: 'rafael@dwimoveisjp.com.br' },
	],
})

async function entrar(page: Page, papel: 'GERENTE' | 'CORRETOR') {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'e2e', nome: 'Gabriel Paiva', papel }))
	await page.route(/\/hub\/(dono|corretor)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const linhas = (page: Page) => page.locator('.dwhub-tabela-linha')

test('o Gerente busca o corretor, envia o lead e vê o envio aguardando, sem "Enviar"', async ({ page }) => {
	await entrar(page, 'GERENTE')
	let enviado = false
	const pedidos: unknown[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route =>
		json(route, {
			...fila(
				enviado
					? {
							...LEAD,
							envio: { situacao: 'AGUARDANDO', corretor: 'Márcia Souza', expiraEm: daquiA(5 * 60_000) },
							podeEnviar: false,
						}
					: LEAD,
			),
			// a API com triagem: o "Delegar" fica no ⋯ depois do envio, e a ausência de "Enviar" se prova com o menu aberto
			correspondentes: [],
		}),
	)
	await page.route(`${API}/leads/l1/envios`, async route => {
		pedidos.push(route.request().postDataJSON())
		// a releitura depois do envio já traz o envio aguardando
		enviado = true
		await json(route, { envioId: 'e1', expiraEm: daquiA(5 * 60_000) }, 201)
	})

	await page.goto('/dwhub/leads/lista')
	await linhas(page).first().getByRole('button', { name: 'Enviar' }).click()

	const dialogo = page.getByRole('dialog', { name: 'Enviar lead' })
	await expect(dialogo).toBeVisible()
	await expect(dialogo.getByRole('button', { name: 'Enviar lead' })).toBeDisabled()
	await dialogo.getByLabel('Buscar corretor').fill('marcia')
	await expect(dialogo.getByRole('radio')).toHaveCount(1)
	await dialogo.getByText('Márcia Souza · marcia@dwimoveisjp.com.br').click()
	await dialogo.getByRole('button', { name: 'Enviar lead' }).click()

	await expect(dialogo).toHaveCount(0)
	// com o responsável que o diálogo mostra: sem corretor (segundo review da #192)
	expect(pedidos).toEqual([{ corretorId: MARCIA, responsavelEsperadoId: null }])
	await expect(page.getByRole('status').filter({ hasText: 'Lead enviado a Márcia Souza' })).toBeVisible()
	// task 76: o envio vivo é um selo com o que falta do prazo (review da #197: o texto de antes ficou aqui)
	await expect(linhas(page).first()).toContainText(/Aguardando Márcia Souza · [45] min/)
	// o "Enviar" saiu da linha com o envio, e o foco não se perde no <body>: cai na região da lista
	await expect(page.locator('[data-slot="regiao-da-lista"]')).toBeFocused()
	await expect(linhas(page).first().getByRole('button', { name: 'Enviar' })).toHaveCount(0)
	// a ausência só prova algo com o ⋯ aberto: o "Delegar" visível mostra que o menu está aberto
	await linhas(page).first().getByRole('button', { name: 'Mais ações para Ana Paula Moreira' }).click()
	await expect(page.getByRole('menuitem', { name: 'Delegar' })).toBeVisible()
	await expect(page.getByRole('menuitem', { name: /^(Enviar ao corretor|Redistribuir)$/ })).toHaveCount(0)
})

/** Review da #439: o envio da distribuição não barra o da gerente, e o diálogo diz o que ele causa. */
test('o lead que está com um corretor pela distribuição automática abre o "Enviar lead" com o aviso', async ({
	page,
}) => {
	await entrar(page, 'GERENTE')
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route =>
		json(
			route,
			fila({
				...LEAD,
				envio: {
					situacao: 'AGUARDANDO',
					corretor: 'Márcia Souza',
					expiraEm: daquiA(5 * 60_000),
					distribuicao: { tentativa: 1, de: 3 },
				},
			}),
		),
	)

	await page.goto('/dwhub/leads/lista')
	await linhas(page).first().getByRole('button', { name: 'Enviar' }).click()

	await expect(page.getByRole('dialog', { name: 'Enviar lead' })).toContainText(
		'Este lead está com Márcia Souza pela distribuição automática.',
	)
})

/** Task 118 (C-14): a gerente se escolhe como destino. A leitura traz `voce`; o envio a si vale na hora. */
test('a gerente se escolhe em "Você (Nome)", o lead passa a ser dela na hora, sem "Aguardando"', async ({
	page,
}) => {
	const ANA = '99999999-9999-4999-8999-999999999999'
	const voce = { id: ANA, nome: 'Ana Lima', email: 'ana.lima@dwaprova.com.br' }
	await entrar(page, 'GERENTE')
	let enviado = false
	const pedidos: unknown[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route =>
		json(route, {
			...fila(enviado ? { ...LEAD, corretor: 'Ana Lima', corretorId: ANA, podeEnviar: true } : LEAD),
			voce,
		}),
	)
	await page.route(`${API}/leads/l1/envios`, async route => {
		pedidos.push(route.request().postDataJSON())
		enviado = true
		await json(route, { envioId: 'e2', expiraEm: daquiA(5 * 60_000) }, 201)
	})

	await page.goto('/dwhub/leads/lista')
	await linhas(page).first().getByRole('button', { name: 'Enviar' }).click()

	const dialogo = page.getByRole('dialog', { name: 'Enviar lead' })
	await expect(dialogo).toBeVisible()
	// "Você" vem primeiro, antes dos corretores
	const radios = dialogo.getByRole('radio')
	await expect(radios).toHaveCount(3)
	await expect(radios.first()).toHaveAccessibleName('Você (Ana Lima) · ana.lima@dwaprova.com.br')
	await dialogo.getByText('Você (Ana Lima) · ana.lima@dwaprova.com.br').click()
	// antes de enviar, o rodapé diz que o lead muda de dono na hora (e não o prazo de 5 minutos)
	await expect(dialogo).toContainText('O lead passa a ser seu na hora.')
	await expect(dialogo).not.toContainText('tem 5 minutos para aceitar')
	await dialogo.getByRole('button', { name: 'Enviar lead' }).click()

	await expect(dialogo).toHaveCount(0)
	expect(pedidos).toEqual([{ corretorId: ANA, responsavelEsperadoId: null }])
	await expect(page.getByRole('status').filter({ hasText: 'O lead agora é seu.' })).toBeVisible()
	await expect(linhas(page).first()).toContainText('Ana Lima')
	await expect(linhas(page).first()).not.toContainText('Aguardando')
})

test('o envio que outro Gerente já fez fecha o diálogo, relê a fila e deixa o erro', async ({ page }) => {
	await entrar(page, 'GERENTE')
	let leituras = 0
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		leituras++
		return json(route, fila(LEAD))
	})
	await page.route(`${API}/leads/l1/envios`, route => json(route, { error: 'ENVIO_EM_ANDAMENTO' }, 409))

	await page.goto('/dwhub/leads/lista')
	await linhas(page).first().getByRole('button', { name: 'Enviar' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Enviar lead' })
	await dialogo.getByText('Rafael Lima · rafael@dwimoveisjp.com.br').click()
	const antes = leituras
	await dialogo.getByRole('button', { name: 'Enviar lead' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(
		page.getByText('Este lead já foi enviado a um corretor, que ainda tem tempo para aceitar.'),
	).toBeVisible()
	expect(leituras).toBeGreaterThan(antes)
})

test('o lead com responsável é redistribuído, e o responsável não está entre as opções', async ({ page }) => {
	await entrar(page, 'GERENTE')
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route =>
		json(route, fila({ ...LEAD, corretor: 'Rafael Lima', corretorId: RAFAEL })),
	)

	await page.goto('/dwhub/leads/lista')
	// "Redistribuir" nunca é a ação cheia da linha (task 125-B3): mora no ⋯
	await linhas(page).first().getByRole('button', { name: 'Mais ações para Ana Paula Moreira' }).click()
	await page.getByRole('menuitem', { name: 'Redistribuir' }).click()

	const dialogo = page.getByRole('dialog', { name: 'Redistribuir lead' })
	await expect(dialogo).toContainText('Ana Paula Moreira · hoje com Rafael Lima')
	await expect(dialogo.getByRole('radio')).toHaveCount(1)
	await expect(dialogo.getByText('Rafael Lima · rafael@dwimoveisjp.com.br')).toHaveCount(0)
})

const B02_VAZIA = {
	contagem: {
		TODOS: 0,
		NOVO: 0,
		CONTATO_PENDENTE: 0,
		CONTATO_REALIZADO: 0,
		EM_AVALIACAO: 0,
		RECUPERADO: 0,
		SEM_POSSIBILIDADE: 0,
	},
	leads: [],
	enviados: [],
}

const enviadoA = (expiraEm: string) => ({
	envioId: 'e1',
	leadId: 'l1',
	cliente: 'Carla da Captura',
	origem: 'INSTAGRAM',
	enviadoPor: 'Gabriel Paiva',
	expiraEm,
})

test('o corretor aceita o envio: o lead entra na fila dele', async ({ page }) => {
	await entrar(page, 'CORRETOR')
	let aceito = false
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route =>
		json(
			route,
			aceito
				? {
						...B02_VAZIA,
						contagem: { ...B02_VAZIA.contagem, TODOS: 1, NOVO: 1 },
						leads: [
							{
								id: 'l1',
								clienteId: null,
								cliente: 'Carla da Captura',
								cpf: null,
								telefone: '83999998888',
								motivoDoBloqueio: null,
								esperandoDesdeEm: daquiA(-60_000),
								estado: 'NOVO',
								podeLiberar: false,
								proximoContato: 'CONTATO_PENDENTE',
								origem: 'INSTAGRAM',
								observacao: null,
							},
						],
					}
				: { ...B02_VAZIA, enviados: [enviadoA(daquiA(4 * 60_000))] },
		),
	)
	await page.route(`${API}/leads/envios/e1/aceite`, route => {
		aceito = true
		return json(route, { leadId: 'l1', clienteId: null })
	})

	await page.goto('/dwhub/leads')
	const painel = page.getByRole('region', { name: 'Enviados para você' })
	await expect(painel).toContainText('Carla da Captura')
	await expect(painel).toContainText('Enviado por Gabriel Paiva')
	await expect(painel).toContainText(/expira em [45] min/)
	await painel.getByRole('button', { name: 'Aceitar' }).click()

	await expect(page.getByRole('status').filter({ hasText: 'Lead aceito' })).toBeVisible()
	await expect(page.getByRole('region', { name: 'Enviados para você' })).toHaveCount(0)
	await expect(linhas(page).first()).toContainText('WhatsApp (83) 9 9999-8888')
})

test('o envio sai da B02 quando o prazo passa, sem esperar a API', async ({ page }) => {
	await entrar(page, 'CORRETOR')
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route =>
		json(route, { ...B02_VAZIA, enviados: [enviadoA(daquiA(2_500))] }),
	)

	await page.goto('/dwhub/leads')
	await expect(page.getByRole('region', { name: 'Enviados para você' })).toBeVisible()
	await expect(page.getByRole('region', { name: 'Enviados para você' })).toHaveCount(0, { timeout: 6_000 })
})

test('o aceite que chega depois do prazo relê a B02 e diz que o lead saiu da lista', async ({ page }) => {
	await entrar(page, 'CORRETOR')
	let expirou = false
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route =>
		json(route, expirou ? B02_VAZIA : { ...B02_VAZIA, enviados: [enviadoA(daquiA(4 * 60_000))] }),
	)
	await page.route(`${API}/leads/envios/e1/aceite`, route => {
		expirou = true
		return json(route, { error: 'ENVIO_EXPIRADO' }, 409)
	})

	await page.goto('/dwhub/leads')
	await page
		.getByRole('region', { name: 'Enviados para você' })
		.getByRole('button', { name: 'Aceitar' })
		.click()

	await expect(
		page.getByText('O prazo de 5 minutos deste envio acabou, e o lead saiu da sua lista.'),
	).toBeVisible()
	await expect(page.getByRole('region', { name: 'Enviados para você' })).toHaveCount(0)
})
