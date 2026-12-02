import { expect, type Locator, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 125-B4c · Prova de clique da linha da B02 (a lista de leads do corretor): o botão principal e o ⋯ de cada
 * linha, cada item do menu e o encaixe do menu `position: fixed` no painel que rola de lado (C-12, C-14, C-16, D-15,
 * L-3, spec :428). Clique de mouse de verdade (`locator.click()` e `page.mouse`), sem `force` nem `dispatchEvent`.
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 *
 * As quatro linhas da fixture, uma por forma de L-3:
 * - NOVO, sem cliente: principal "Marcar contato pendente"; menu Liberar, Informar CPF, Encerrar.
 * - CONTATO_PENDENTE, com cliente: principal "Marcar contato realizado"; menu Encerrar (D-15: selo âmbar).
 * - SEM_POSSIBILIDADE: sem principal; menu só com "Reabrir".
 * - CONTATO_REALIZADO, sem cliente, a última: principal Liberar; menu "Enviar para avaliação", Informar CPF, Encerrar.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const ha = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString()

const LEADS = [
	{
		id: 'l1',
		clienteId: null,
		cliente: 'Ana Paula Moreira',
		cpf: '•••.318.•••-••',
		motivoDoBloqueio: null,
		esperandoDesdeEm: ha(2),
		estado: 'NOVO',
		podeLiberar: true,
		podeEncerrar: true,
		proximoContato: 'CONTATO_PENDENTE',
		origem: null,
		observacao: null,
	},
	{
		id: 'l2',
		clienteId: 'c2',
		cliente: 'Bruno Carvalho Lima',
		cpf: '•••.452.•••-••',
		motivoDoBloqueio: null,
		esperandoDesdeEm: ha(30),
		estado: 'CONTATO_PENDENTE',
		podeLiberar: false,
		podeEncerrar: true,
		proximoContato: 'CONTATO_REALIZADO',
		origem: null,
		observacao: null,
	},
	{
		id: 'l3',
		clienteId: null,
		cliente: 'Carla Menezes Souza',
		cpf: '•••.771.•••-••',
		motivoDoBloqueio: null,
		esperandoDesdeEm: ha(80),
		estado: 'SEM_POSSIBILIDADE',
		podeLiberar: false,
		podeEncerrar: false,
		proximoContato: 'NOVO',
		origem: null,
		observacao: null,
	},
	{
		id: 'l4',
		clienteId: null,
		cliente: 'Diego Ferreira Rocha',
		cpf: '•••.906.•••-••',
		motivoDoBloqueio: null,
		esperandoDesdeEm: ha(5),
		estado: 'CONTATO_REALIZADO',
		podeLiberar: true,
		podeEncerrar: true,
		proximoContato: 'EM_AVALIACAO',
		origem: null,
		observacao: null,
	},
]

const FILA = {
	contagem: {
		TODOS: 4,
		NOVO: 1,
		CONTATO_PENDENTE: 1,
		CONTATO_REALIZADO: 1,
		EM_AVALIACAO: 0,
		RECUPERADO: 0,
		SEM_POSSIBILIDADE: 1,
	},
	leads: LEADS,
}

/** Os PATCH de `/leads/:id/contato` que a tela mandou: o corpo diz para onde o lead foi. */
interface Contato {
	id: string
	corpo: unknown
}

async function abrirB02(page: Page, largura: number): Promise<Contato[]> {
	const contatos: Contato[] = []
	await page.setViewportSize({ width: largura, height: 1000 })
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route => json(route, FILA))
	await page.route(/\/leads\/[^/]+\/contato$/, route => {
		contatos.push({
			id: new URL(route.request().url()).pathname.split('/')[2] ?? '',
			corpo: route.request().postDataJSON(),
		})
		return json(route, {})
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/leads')
	await expect(linha(page, 'Ana Paula Moreira')).toBeVisible()
	// a splash da entrada cobre a tela por um instante: o clique de mouse só vale depois dela
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	return contatos
}

const linha = (page: Page, nome: string) => page.locator('.dwhub-tabela-linha').filter({ hasText: nome })
const maisAcoes = (page: Page, nome: string) =>
	linha(page, nome).getByRole('button', { name: `Mais ações para ${nome}` })
/** O botão cheio (`LinkDeAcao destaque`): o `td` do nome também leva `data-destaque`, por isso o `button`. */
const CHEIO = 'button[data-destaque="true"]'
const painel = (page: Page) => page.getByRole('region', { name: 'Fila de leads' })

/** Rola o painel até o fim (a coluna de ações é a última): setup do teste, a medida vem depois. */
async function rolarOPainelAoFim(page: Page) {
	await painel(page).evaluate(el => {
		el.scrollLeft = el.scrollWidth
	})
}

async function abrirOMenu(page: Page, nome: string) {
	await maisAcoes(page, nome).click()
	const menu = page.getByRole('menu', { name: `Mais ações para ${nome}` })
	await expect(menu).toBeVisible()
	return menu
}

/**
 * A prova de clique de um controle (L-374): a caixa visível e com tamanho, o elemento no centro dela é ele ou um
 * filho, e o clique é o do ponteiro (`page.mouse`) nesse centro. Devolve o centro.
 */
async function clicarComOMouse(page: Page, alvo: Locator) {
	await expect(alvo).toBeVisible()
	const caixa = await alvo.boundingBox()
	if (!caixa || caixa.width <= 0 || caixa.height <= 0) throw new Error('o controle não tem caixa')
	const x = caixa.x + caixa.width / 2
	const y = caixa.y + caixa.height / 2
	const noCentro = await alvo.evaluate(
		(el, ponto) => {
			const topo = document.elementFromPoint(ponto.x, ponto.y)
			return topo ? (el.contains(topo) ? 'ele' : `outro: ${topo.tagName} ${topo.className}`) : 'nada'
		},
		{ x, y },
	)
	expect(noCentro, 'o elemento no centro do controle').toBe('ele')
	await page.mouse.click(x, y)
}

const DIALOGO_DE_ENCERRAR = (nome: string) => `Encerrar o lead de ${nome}?`

for (const largura of [1440, 1024, 901]) {
	test(`a ${largura} px o ⋯ e o botão principal de cada linha recebem o clique do mouse`, async ({
		page,
	}) => {
		const contatos = await abrirB02(page, largura)
		const nomes = LEADS.map(l => l.cliente)
		const principais: Record<string, string | null> = {
			'Ana Paula Moreira': 'Marcar contato pendente',
			'Bruno Carvalho Lima': 'Marcar contato realizado',
			'Carla Menezes Souza': null,
			'Diego Ferreira Rocha': 'Liberar',
		}

		for (const nome of nomes) {
			// o ⋯ de toda linha: o clique abre o menu (o estado muda no próprio ⋯), outro clique fecha
			await rolarOPainelAoFim(page)
			const gatilho = maisAcoes(page, nome)
			await expect(gatilho).toHaveAttribute('aria-expanded', 'false')
			await clicarComOMouse(page, gatilho)
			await expect(gatilho).toHaveAttribute('aria-expanded', 'true')
			await expect(page.getByRole('menu', { name: `Mais ações para ${nome}` })).toBeVisible()
			await page.keyboard.press('Escape')
			await expect(gatilho).toHaveAttribute('aria-expanded', 'false')
		}

		for (const nome of nomes) {
			const rotulo = principais[nome]
			const principal = rotulo ? linha(page, nome).getByRole('button', { name: rotulo, exact: true }) : null
			if (!principal) continue
			await rolarOPainelAoFim(page)
			await clicarComOMouse(page, principal)
			if (rotulo === 'Liberar') {
				const dialogo = page.getByRole('dialog', { name: 'Liberar continuação' })
				await expect(dialogo).toBeVisible()
				await page.keyboard.press('Escape')
				await expect(dialogo).toHaveCount(0)
			}
		}
		// as duas ações de contato foram mandadas, cada uma para o próximo estado do lead
		await expect
			.poll(() => contatos)
			.toEqual([
				{ id: 'l1', corpo: { estado: 'CONTATO_PENDENTE' } },
				{ id: 'l2', corpo: { estado: 'CONTATO_REALIZADO' } },
			])
	})
}

for (const largura of [1440, 1024, 901]) {
	test(`o menu da última linha não é cortado a ${largura}`, async ({ page }) => {
		await abrirB02(page, largura)
		const alvo = 'Diego Ferreira Rocha'
		if (largura === 901) {
			// o pré-requisito: a tabela rola de lado no painel (é ele que cortaria um menu absoluto)
			const medida = await painel(page).evaluate(el => ({
				rola: el.scrollWidth > el.clientWidth,
				overflowX: getComputedStyle(el).overflowX,
			}))
			expect(medida, 'a 901 a tabela rola de lado no painel').toEqual({ rola: true, overflowX: 'auto' })
		}
		await rolarOPainelAoFim(page)
		const menu = await abrirOMenu(page, alvo)
		const itens = menu.getByRole('menuitem')
		await expect(itens).toHaveText(['Enviar para avaliação', 'Informar CPF', 'Encerrar'])

		const painelAntes = await painel(page).evaluate(el => el.scrollLeft)

		// o retângulo do menu contra o da janela
		const retangulo = await menu.evaluate(el => {
			const r = el.getBoundingClientRect()
			return {
				esquerda: r.left,
				topo: r.top,
				direita: r.right,
				base: r.bottom,
				janelaL: document.documentElement.clientWidth,
				janelaA: document.documentElement.clientHeight,
				posicao: getComputedStyle(el).position,
			}
		})
		expect(retangulo.posicao).toBe('fixed')
		expect(retangulo.esquerda, 'esquerda do menu').toBeGreaterThanOrEqual(0)
		expect(retangulo.topo, 'topo do menu').toBeGreaterThanOrEqual(0)
		expect(retangulo.direita, 'direita do menu').toBeLessThanOrEqual(retangulo.janelaL)
		expect(retangulo.base, 'base do menu').toBeLessThanOrEqual(retangulo.janelaA)

		// nenhum item é recortado: o elemento no centro de cada um é o próprio item
		const n = await itens.count()
		for (let i = 0; i < n; i++) {
			const item = itens.nth(i)
			const quem = await item.evaluate(el => {
				const r = el.getBoundingClientRect()
				const topo = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
				return { cheio: r.width > 0 && r.height > 0, ele: !!topo && el.contains(topo), topo: topo?.tagName }
			})
			expect(quem, `item ${i} do menu`).toMatchObject({ cheio: true, ele: true })
		}

		// o item mais baixo é clicável sem rolar nada: nem a página, nem o painel
		await clicarComOMouse(page, itens.last())
		await expect(page.getByRole('dialog', { name: DIALOGO_DE_ENCERRAR(alvo) })).toBeVisible()
		expect(await painel(page).evaluate(el => el.scrollLeft)).toBe(painelAntes)
	})
}

test('cada item do menu abre o diálogo certo, e fechar devolve o foco ao ⋯ da linha', async ({ page }) => {
	await abrirB02(page, 1440)

	// Liberar (a principal da Ana é o contato: o Liberar mora no menu)
	let menu = await abrirOMenu(page, 'Ana Paula Moreira')
	await expect(menu.getByRole('menuitem')).toHaveText(['Liberar', 'Informar CPF', 'Encerrar'])
	await clicarComOMouse(page, menu.getByRole('menuitem', { name: 'Liberar', exact: true }))
	let dialogo = page.getByRole('dialog', { name: 'Liberar continuação' })
	await expect(dialogo).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(dialogo).toHaveCount(0)
	await expect(maisAcoes(page, 'Ana Paula Moreira')).toBeFocused()

	// Informar CPF
	menu = await abrirOMenu(page, 'Ana Paula Moreira')
	await clicarComOMouse(page, menu.getByRole('menuitem', { name: 'Informar CPF' }))
	dialogo = page.getByRole('dialog', { name: 'Vincular ao cliente' })
	await expect(dialogo).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(dialogo).toHaveCount(0)
	await expect(maisAcoes(page, 'Ana Paula Moreira')).toBeFocused()

	// Encerrar
	menu = await abrirOMenu(page, 'Ana Paula Moreira')
	await clicarComOMouse(page, menu.getByRole('menuitem', { name: 'Encerrar' }))
	dialogo = page.getByRole('dialog', { name: 'Encerrar o lead de Ana Paula Moreira?' })
	await expect(dialogo).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(dialogo).toHaveCount(0)
	await expect(maisAcoes(page, 'Ana Paula Moreira')).toBeFocused()
})

test('Encerrar é o único item em vermelho e o último do menu; a linha encerrada só tem o Reabrir', async ({
	page,
}) => {
	const contatos = await abrirB02(page, 1440)

	const menu = await abrirOMenu(page, 'Diego Ferreira Rocha')
	const itens = menu.getByRole('menuitem')
	await expect(itens.last()).toHaveText('Encerrar')
	await expect(menu.locator('[data-perigo]')).toHaveText(['Encerrar'])
	// a cor vem do token de perigo: só o Encerrar difere dos outros itens
	const cores = await itens.evaluateAll(els => els.map(el => getComputedStyle(el).color))
	expect(cores.at(-1)).not.toBe(cores[0])
	expect(new Set(cores.slice(0, -1)).size).toBe(1)
	await page.keyboard.press('Escape')

	// "Enviar para avaliação" é o contato quando a principal é o Liberar: o menu o leva
	const menuDoDiego = await abrirOMenu(page, 'Diego Ferreira Rocha')
	await clicarComOMouse(page, menuDoDiego.getByRole('menuitem', { name: 'Enviar para avaliação' }))
	await expect.poll(() => contatos).toEqual([{ id: 'l4', corpo: { estado: 'EM_AVALIACAO' } }])

	// SEM_POSSIBILIDADE: sem principal; com o menu aberto (o elemento à vista) vê-se só o Reabrir, sem Encerrar
	const menuDaCarla = await abrirOMenu(page, 'Carla Menezes Souza')
	await expect(menuDaCarla.getByRole('menuitem')).toHaveText(['Reabrir'])
	await expect(menuDaCarla.getByRole('menuitem', { name: 'Encerrar' })).toHaveCount(0)
	await expect(linha(page, 'Carla Menezes Souza').locator(CHEIO)).toHaveCount(0)
	await clicarComOMouse(page, menuDaCarla.getByRole('menuitem', { name: 'Reabrir' }))
	await expect.poll(() => contatos.at(-1)).toEqual({ id: 'l3', corpo: { estado: 'NOVO' } })
})

test('Esc devolve o foco ao ⋯', async ({ page }) => {
	await abrirB02(page, 1440)
	const gatilho = maisAcoes(page, 'Bruno Carvalho Lima')
	const menu = await abrirOMenu(page, 'Bruno Carvalho Lima')
	// aberto, o foco está no 1º item (e não no ⋯): é de lá que o Esc o devolve
	await expect(menu.getByRole('menuitem', { name: 'Encerrar' })).toBeFocused()
	await expect(gatilho).not.toBeFocused()
	await page.keyboard.press('Escape')
	await expect(menu).toHaveCount(0)
	await expect(gatilho).toHaveAttribute('aria-expanded', 'false')
	await expect(gatilho).toBeFocused()
})

test('rolar o painel fecha o menu e o foco fica no ⋯', async ({ page }) => {
	await abrirB02(page, 901)
	const nome = 'Bruno Carvalho Lima'
	const gatilho = maisAcoes(page, nome)
	// pelo teclado: o foco no ⋯ e a seta para baixo abrem o menu, com o foco no 1º item
	await gatilho.focus()
	await page.keyboard.press('ArrowDown')
	const menu = page.getByRole('menu', { name: `Mais ações para ${nome}` })
	await expect(menu).toBeVisible()
	await expect(menu.getByRole('menuitem', { name: 'Encerrar' })).toBeFocused()

	// a rolagem de lado do painel, com a roda do mouse sobre a 1ª coluna da linha (longe do menu)
	const caixa = await linha(page, nome).boundingBox()
	if (!caixa) throw new Error('a linha não tem caixa')
	// o foco no ⋯ já levou o painel ao fim: a roda volta para a esquerda
	const antes = await painel(page).evaluate(el => el.scrollLeft)
	expect(antes, 'o painel rola de lado a 901').toBeGreaterThan(0)
	await page.mouse.move(caixa.x + 60, caixa.y + caixa.height / 2)
	await page.mouse.wheel(-120, 0)
	await expect.poll(() => painel(page).evaluate(el => el.scrollLeft)).toBeLessThan(antes)

	await expect(menu).toHaveCount(0)
	await expect(gatilho).toHaveAttribute('aria-expanded', 'false')
	// o foco é o ⋯ da mesma linha: o elemento ativo é o botão "Mais ações para <esta linha>"
	await expect(gatilho).toBeFocused()
	expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe(
		`Mais ações para ${nome}`,
	)
})

test('redimensionar com o menu aberto o fecha e o foco fica no ⋯', async ({ page }) => {
	await abrirB02(page, 1440)
	const nome = 'Ana Paula Moreira'
	const menu = await abrirOMenu(page, nome)
	await expect(menu).toBeVisible()
	await page.setViewportSize({ width: 1300, height: 1000 })
	await expect(menu).toHaveCount(0)
	await expect(maisAcoes(page, nome)).toBeFocused()
})

test('a linha CONTATO_PENDENTE tem o selo âmbar e um só botão cheio, o do contato (D-15)', async ({
	page,
}) => {
	const contatos = await abrirB02(page, 1440)
	const nome = 'Bruno Carvalho Lima'
	const dela = linha(page, nome)

	const selo = dela.locator('.dwhub-selo', { hasText: 'Contato pendente' })
	await expect(selo).toHaveAttribute('data-tom', 'warn')

	const cheios = dela.locator(CHEIO)
	await expect(cheios).toHaveCount(1)
	await expect(cheios).toHaveText('Marcar contato realizado')

	// com o menu aberto (o elemento à vista) o contato não se repete nele: só o Encerrar
	const menu = await abrirOMenu(page, nome)
	await expect(menu.getByRole('menuitem')).toHaveText(['Encerrar'])
	await expect(menu.getByRole('menuitem', { name: 'Marcar contato realizado' })).toHaveCount(0)
	await expect(dela.locator(CHEIO)).toHaveCount(1)
	await page.keyboard.press('Escape')

	// a outra linha mostra que o botão cheio existe noutro estado: a Diego tem o Liberar como único cheio
	await expect(linha(page, 'Diego Ferreira Rocha').locator(CHEIO)).toHaveText('Liberar')

	await clicarComOMouse(page, cheios)
	await expect.poll(() => contatos).toEqual([{ id: 'l2', corpo: { estado: 'CONTATO_REALIZADO' } }])
})
