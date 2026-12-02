import { expect, type Locator, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 101 (PR B) · O corretor encerra um lead da B02: o diálogo B03.1 manda `POST /leads/:id/encerramento`
 * sem corpo, o lead vai para "Sem possibilidade" (com "Reabrir") e a recusa de linha velha relê a fila.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`), com o estado do lead.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

type Estado = 'NOVO' | 'SEM_POSSIBILIDADE' | 'RECUPERADO'

interface Fila {
	estado: Estado
	leituras: number
	/** O "Liberar" à vista na linha (B03). */
	podeLiberar?: boolean
	/** Derruba com 500 toda leitura depois da primeira. */
	leituraEm500?: boolean
	/** Segura toda leitura depois da primeira. */
	atrasoMs?: number
}

const lead = (estado: Estado, podeLiberar = false) => ({
	id: 'l1',
	clienteId: null,
	cliente: 'Ana Paula Moreira',
	cpf: '•••.318.•••-••',
	motivoDoBloqueio: null,
	esperandoDesdeEm: new Date(Date.now() - 2 * 3_600_000).toISOString(),
	estado,
	podeLiberar,
	podeEncerrar: estado === 'NOVO',
	proximoContato: estado === 'NOVO' ? 'CONTATO_PENDENTE' : 'NOVO',
	origem: null,
	observacao: null,
})

const leitura = (estado: Estado, aba: string | null, podeLiberar = false) => ({
	contagem: {
		TODOS: 1,
		NOVO: estado === 'NOVO' ? 1 : 0,
		CONTATO_PENDENTE: 0,
		CONTATO_REALIZADO: 0,
		EM_AVALIACAO: 0,
		RECUPERADO: estado === 'RECUPERADO' ? 1 : 0,
		SEM_POSSIBILIDADE: estado === 'SEM_POSSIBILIDADE' ? 1 : 0,
	},
	leads: aba === null || aba === estado ? [lead(estado, podeLiberar)] : [],
})

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

/** `GET /hub/corretor/leads`, com o lead no estado de `fila.estado` e a aba pedida na query. */
async function montarFila(page: Page, fila: Fila) {
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, async route => {
		fila.leituras++
		if (fila.leituraEm500 && fila.leituras > 1) return route.fulfill({ status: 500, body: '' })
		if (fila.atrasoMs && fila.leituras > 1) await new Promise(r => setTimeout(r, fila.atrasoMs))
		const aba = new URL(route.request().url()).searchParams.get('estado')
		return json(route, leitura(fila.estado, aba, fila.podeLiberar))
	})
}

/** Só teclado: Tab até o controle ficar com o foco (o limite evita laço infinito se ele não for alcançável). */
async function tabAte(page: Page, alvo: Locator) {
	for (let i = 0; i < 80; i++) {
		if (await alvo.evaluate(el => el === document.activeElement).catch(() => false)) return
		await page.keyboard.press('Tab')
	}
	throw new Error('o Tab não chegou ao controle')
}

const linhas = (page: Page) => page.locator('.dwhub-tabela-linha')

/** O ⋯ da primeira linha (125-B4, L-3): o "Encerrar" e o "Reabrir" moram no menu dele, não na linha. */
const maisAcoes = (page: Page) =>
	linhas(page)
		.first()
		.getByRole('button', { name: /^Mais ações para / })

/**
 * Abre o menu ⋯ da primeira linha. Uma ausência de ação só se afirma com ele aberto: com o menu fechado, "não há
 * botão Encerrar" passa sempre (C-14).
 */
async function abrirMenu(page: Page) {
	await maisAcoes(page).click()
	const menu = page.getByRole('menu')
	await expect(menu).toBeVisible()
	return menu
}

async function abrirDialogo(page: Page) {
	const menu = await abrirMenu(page)
	await menu.getByRole('menuitem', { name: 'Encerrar' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Encerrar o lead de Ana Paula Moreira?' })
	await expect(dialogo).toBeVisible()
	return dialogo
}

test('encerrar manda o POST sem corpo, avisa e o lead aparece em "Sem possibilidade" com "Reabrir"', async ({
	page,
}) => {
	await entrar(page)
	const fila: Fila = { estado: 'NOVO', leituras: 0 }
	await montarFila(page, fila)
	const posts: (string | null)[] = []
	await page.route(`${API}/leads/l1/encerramento`, route => {
		posts.push(route.request().postData())
		fila.estado = 'SEM_POSSIBILIDADE'
		return json(route, {})
	})

	await page.goto('/dwhub/leads')
	const dialogo = await abrirDialogo(page)
	await dialogo.getByRole('button', { name: 'Encerrar' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByRole('status').filter({ hasText: 'Lead encerrado.' })).toBeVisible()
	expect(posts).toEqual([null])

	await page.getByRole('tab', { name: /Sem possibilidade/ }).click()
	await expect(linhas(page).first()).toContainText('Ana Paula Moreira')
	// SEM_POSSIBILIDADE não tem ação principal (L-3): o "Reabrir" está no menu, e o "Encerrar" não
	const menu = await abrirMenu(page)
	await expect(menu.getByRole('menuitem', { name: 'Reabrir' })).toBeVisible()
	await expect(menu.getByRole('menuitem', { name: 'Encerrar' })).toHaveCount(0)
})

test('409 TRANSICAO_INVALIDA fecha o diálogo, relê a fila e diz que a lista foi atualizada', async ({
	page,
}) => {
	await entrar(page)
	const fila: Fila = { estado: 'NOVO', leituras: 0 }
	await montarFila(page, fila)
	await page.route(`${API}/leads/l1/encerramento`, route => {
		// outra sessão já mudou o lead: a releitura traz o estado de agora
		fila.estado = 'SEM_POSSIBILIDADE'
		return json(route, { error: 'TRANSICAO_INVALIDA' }, 409)
	})

	await page.goto('/dwhub/leads')
	const dialogo = await abrirDialogo(page)
	const antes = fila.leituras
	await dialogo.getByRole('button', { name: 'Encerrar' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText('Este lead mudou de situação. A lista foi atualizada.')).toBeVisible()
	expect(fila.leituras).toBeGreaterThan(antes)
	const menu = await abrirMenu(page)
	await expect(menu.getByRole('menuitem', { name: 'Reabrir' })).toBeVisible()
	await expect(menu.getByRole('menuitem', { name: 'Encerrar' })).toHaveCount(0)
})

test('409 com a releitura em 500 não promete a lista atualizada: manda atualizar a página', async ({
	page,
}) => {
	await entrar(page)
	await montarFila(page, { estado: 'NOVO', leituras: 0, leituraEm500: true })
	await page.route(`${API}/leads/l1/encerramento`, route => json(route, { error: 'TRANSICAO_INVALIDA' }, 409))

	await page.goto('/dwhub/leads')
	const dialogo = await abrirDialogo(page)
	await dialogo.getByRole('button', { name: 'Encerrar' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText('Atualize a página para ver a situação de agora.')).toBeVisible()
	await expect(page.getByText('A lista foi atualizada')).toHaveCount(0)
})

test('dois toques em "Encerrar" do diálogo, com a releitura atrasada, mandam um POST só', async ({
	page,
}) => {
	await entrar(page)
	const fila: Fila = { estado: 'NOVO', leituras: 0, atrasoMs: 1_500 }
	await montarFila(page, fila)
	let posts = 0
	await page.route(`${API}/leads/l1/encerramento`, route => {
		posts++
		fila.estado = 'SEM_POSSIBILIDADE'
		return json(route, {})
	})

	await page.goto('/dwhub/leads')
	const dialogo = await abrirDialogo(page)
	await dialogo.getByRole('button', { name: 'Encerrar' }).dblclick()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByRole('status').filter({ hasText: 'Lead encerrado.' })).toBeVisible()
	expect(posts).toBe(1)
})

test('só com o teclado: fechar o diálogo de encerrar deixa o foco no ⋯ da linha, na fila, não no body', async ({
	page,
}) => {
	await entrar(page)
	const fila: Fila = { estado: 'NOVO', leituras: 0 }
	await montarFila(page, fila)
	await page.route(`${API}/leads/l1/encerramento`, route => {
		fila.estado = 'SEM_POSSIBILIDADE'
		return json(route, {})
	})

	await page.goto('/dwhub/leads')
	const painel = page.getByRole('region', { name: 'Fila de leads' })
	await expect(linhas(page).first()).toContainText('Ana Paula Moreira')
	// Enter no ⋯ abre o menu com o foco no 1º item; a seta desce; Enter no item escolhe
	await tabAte(page, maisAcoes(page))
	await page.keyboard.press('Enter')
	// o lead da fixture não tem cliente: o "Informar CPF" é o 1º item (L-3) e o Encerrar, o último
	await expect(page.getByRole('menuitem', { name: 'Informar CPF' })).toBeFocused()
	await page.keyboard.press('ArrowDown')
	await expect(page.getByRole('menuitem', { name: 'Encerrar' })).toBeFocused()
	await page.keyboard.press('Enter')
	const dialogo = page.getByRole('dialog', { name: 'Encerrar o lead de Ana Paula Moreira?' })
	await expect(dialogo).toBeVisible()
	await tabAte(page, dialogo.getByRole('button', { name: 'Encerrar' }))
	await page.keyboard.press('Enter')

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByRole('status').filter({ hasText: 'Lead encerrado.' })).toBeVisible()
	await expect
		.poll(() => page.evaluate(() => document.activeElement !== document.body), {
			message: 'o foco não pode cair no body depois de fechar',
		})
		.toBe(true)
	expect(await painel.evaluate(el => el.contains(document.activeElement))).toBe(true)
	// o lead encerrado ainda tem o "Reabrir" no menu: o ⋯ da linha dele continua, e o foco volta a ele (C-14)
	await expect(maisAcoes(page)).toBeFocused()
})

test('encerrou (POST 200) mas a releitura da fila falha: avisa para atualizar a página, não só "Lead encerrado."', async ({
	page,
}) => {
	await entrar(page)
	const fila: Fila = { estado: 'NOVO', leituras: 0, leituraEm500: true }
	await montarFila(page, fila)
	await page.route(`${API}/leads/l1/encerramento`, route => {
		fila.estado = 'SEM_POSSIBILIDADE'
		return json(route, {})
	})

	await page.goto('/dwhub/leads')
	const dialogo = await abrirDialogo(page)
	await dialogo.getByRole('button', { name: 'Encerrar' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByText(/Atualize a página/)).toBeVisible()
})

test('500 AUDITORIA_NAO_REGISTRADA depois do commit: o diálogo fecha, a fila é relida e o texto fica no aviso, fora do diálogo', async ({
	page,
}) => {
	await entrar(page)
	const fila: Fila = { estado: 'NOVO', leituras: 0 }
	await montarFila(page, fila)
	await page.route(`${API}/leads/l1/encerramento`, route => {
		// o encerramento já foi gravado; só a auditoria falhou
		fila.estado = 'SEM_POSSIBILIDADE'
		return json(route, { error: 'AUDITORIA_NAO_REGISTRADA' }, 500)
	})

	await page.goto('/dwhub/leads')
	const dialogo = await abrirDialogo(page)
	const antes = fila.leituras
	await dialogo.getByRole('button', { name: 'Encerrar' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect.poll(() => fila.leituras).toBeGreaterThan(antes)
	await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible()
	const menu = await abrirMenu(page)
	await expect(menu.getByRole('menuitem', { name: 'Reabrir' })).toBeVisible()
	await expect(menu.getByRole('menuitem', { name: 'Encerrar' })).toHaveCount(0)
})

test('500 AUDITORIA_NAO_REGISTRADA na liberação, depois do commit: a B03 fecha, a fila é relida e o texto fica no aviso, fora do diálogo', async ({
	page,
}) => {
	await entrar(page)
	const fila: Fila = { estado: 'NOVO', leituras: 0, podeLiberar: true }
	await montarFila(page, fila)
	await page.route(`${API}/leads/l1/liberacao`, route => {
		// a liberação já foi gravada; só a auditoria falhou
		fila.estado = 'RECUPERADO'
		fila.podeLiberar = false
		return json(route, { error: 'AUDITORIA_NAO_REGISTRADA' }, 500)
	})

	await page.goto('/dwhub/leads')
	// o lead NOVO tem o contato como ação principal (L-3): o Liberar está no menu
	const menuAntes = await abrirMenu(page)
	await menuAntes.getByRole('menuitem', { name: 'Liberar', exact: true }).click()
	const dialogo = page.getByRole('dialog', { name: 'Liberar continuação' })
	await dialogo.getByLabel('Motivo da liberação (obrigatório)').fill('Cliente pediu para seguir')
	const antes = fila.leituras
	await dialogo.getByRole('button', { name: 'Liberar continuação' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect.poll(() => fila.leituras).toBeGreaterThan(antes)
	await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible()
	// RECUPERADO não tem principal (L-3); o menu só tem o contato, e o Liberar sumiu
	const menu = await abrirMenu(page)
	await expect(menu.getByRole('menuitem', { name: 'Registrar contato' })).toBeVisible()
	await expect(menu.getByRole('menuitem', { name: 'Liberar', exact: true })).toHaveCount(0)
})

test.describe('a 390 px', () => {
	test.use({ viewport: { width: 390, height: 844 } })

	test('a B02 não rola na horizontal, nem com o diálogo de encerrar aberto', async ({ page }) => {
		await entrar(page)
		await montarFila(page, { estado: 'NOVO', leituras: 0 })

		await page.goto('/dwhub/leads')
		await expect(linhas(page).first()).toContainText('Ana Paula Moreira')
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

		await abrirDialogo(page)
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
	})
})
