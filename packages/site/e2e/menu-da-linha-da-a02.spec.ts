import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, type Locator, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 125-B3c · Prova de clique da linha da A02 (os leads do gerente): o botão principal e o ⋯ de cada linha, cada
 * item do menu, o foco que volta ao ⋯ (Esc, rolar, redimensionar) ou vai à região da lista (a ação ou a releitura que
 * tira o ⋯), o menu `position: fixed` que não é cortado pelo `overflow` do painel, e o cartão do celular (C-14, C-15,
 * L-2, L-4, spec § Contratos). Clique de mouse de verdade (`locator.click()` e `page.mouse`), sem `force` nem
 * `dispatchEvent`. `packages/api` não roda aqui: a API é falsa (`page.route`).
 *
 * As linhas da fixture, uma por forma de L-2 (a "principal" é o botão cheio; o resto vai ao ⋯):
 * - Ana, sem triagem, com corretor: principal Triar; menu Delegar, Redistribuir.
 * - Carla, delegada, com envio aguardando: principal Retomar; menu Triar (o texto âmbar "Aguardando <nome> · <tempo>").
 * - Diego, "Nada consta" (verde), com corretor: sem principal; menu só Redistribuir.
 * - Elisa, "Com restrição" (vermelho), sem corretor: principal Enviar ao corretor; sem ⋯.
 * - Fábio, "Outro" (cinza), com corretor: principal Triar; menu Redistribuir.
 * - Gina, "Pendente" (âmbar), com corretor: principal Triar; menu Redistribuir.
 * - Bruno, da captura, sem corretor, vencendo o prazo, a última: principal Enviar ao corretor; menu Triar, Delegar, Vincular.
 *
 * A A02 não tem Encerrar nem Reabrir (são da B02, L-3): a ausência de cada um se prova com o menu aberto.
 */

const API = 'http://localhost:3101'
const RODRIGO = '66666666-6666-4666-8666-666666666666'
const MARCIA = '11111111-1111-4111-8111-111111111111'
const CAMILA = '44444444-4444-4444-8444-444444444444'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const horasAtras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
const daquiA = (ms: number) => new Date(Date.now() + ms).toISOString()

type Lead = Record<string, unknown>

function lead(id: string, cliente: string, extra: Lead = {}): Lead {
	return {
		id,
		clienteId: `cliente-${id}`,
		cliente,
		cpf: '•••.318.•••-••',
		corretor: null,
		corretorId: null,
		motivoDoBloqueio: null,
		esperandoDesdeEm: horasAtras(30),
		estado: 'NOVO',
		vencendoOPrazo: false,
		origem: null,
		envio: null,
		podeEnviar: true,
		podeVincular: false,
		telefone: '83988887777',
		triagem: null,
		triagemDescricao: null,
		triagemDelegadaA: null,
		...extra,
	}
}

const COM_CAMILA = { corretor: 'Camila Rocha', corretorId: CAMILA }

/** O estado da API falsa: o que a próxima leitura devolve, e quantas leituras já houve. */
interface Falsa {
	/** Carla já foi retomada (o DELETE da delegação foi aceito). */
	retomada: boolean
	/** Os leads que a leitura traz antes dos da fixture. */
	antes: Lead[]
	/** Os ids que a leitura não traz (o lead saiu da fila). */
	fora: Set<string>
	/** Depois de retomar, a linha da Carla já voltou sem nenhuma ação (outra pessoa a triou e a enviou). */
	semAcaoDepoisDeRetomar: boolean
	leituras: number
	retomadas: string[]
}

function leadsDaFixture(f: Falsa): Lead[] {
	const carla = lead('l2', 'Carla Menezes Souza', {
		triagemDelegadaA: f.retomada ? null : { id: RODRIGO, nome: 'Rodrigo Caldas' },
		envio: { situacao: 'AGUARDANDO', corretor: 'Márcia Souza', expiraEm: daquiA(4 * 60_000) },
		podeEnviar: false,
		...(f.retomada && f.semAcaoDepoisDeRetomar ? { triagem: 'NOME_LIMPO' } : {}),
	})
	const todos = [
		lead('l1', 'Ana Paula Moreira', COM_CAMILA),
		carla,
		lead('l3', 'Diego Ferreira Rocha', { ...COM_CAMILA, triagem: 'NOME_LIMPO', estado: 'EM_AVALIACAO' }),
		lead('l4', 'Elisa Prado Nunes', { triagem: 'NOME_SUJO', estado: 'CONTATO_REALIZADO' }),
		lead('l5', 'Fábio Antunes Leal', { ...COM_CAMILA, triagem: 'OUTRO', triagemDescricao: 'Mora fora' }),
		lead('l6', 'Gina Alves Pontes', { ...COM_CAMILA, triagem: 'NOME_LIMPAVEL', estado: 'CONTATO_PENDENTE' }),
		lead('l7', 'Bruno Carvalho Lima', {
			clienteId: null,
			cpf: null,
			podeVincular: true,
			mesmoWhatsApp: null,
			origem: 'INSTAGRAM',
			estado: 'CONTATO_PENDENTE',
			vencendoOPrazo: true,
			esperandoDesdeEm: horasAtras(24 * 4),
		}),
	]
	return [...f.antes, ...todos].filter(l => !f.fora.has(String(l.id)))
}

function fila(f: Falsa) {
	const leads = leadsDaFixture(f)
	return {
		indicadores: {
			naFila: leads.length,
			novosNaSemana: 2,
			contatoPendente: 2,
			vencendoOPrazo: 1,
			recuperadosNoMes: 0,
			recuperadosSobreContatados: 0,
		},
		prazoDeContatoDias: 2,
		contagem: {
			TODOS: leads.length,
			NOVO: 3,
			CONTATO_PENDENTE: 2,
			CONTATO_REALIZADO: 1,
			EM_AVALIACAO: 1,
			RECUPERADO: 0,
		},
		corretores: [{ id: CAMILA, nome: 'Camila Rocha' }],
		correspondentes: [{ id: RODRIGO, nome: 'Rodrigo Caldas' }],
		paraEnviar: [
			{ id: MARCIA, nome: 'Márcia Souza', email: 'marcia@dwimoveisjp.com.br' },
			{ id: CAMILA, nome: 'Camila Rocha', email: 'camila@dwimoveisjp.com.br' },
		],
		leads,
		agora: new Date().toISOString(),
	}
}

/** Entra como gerente e abre a A02 numa largura, com a API falsa. Devolve o estado dela (para mudar a leitura). */
async function abrirA02(page: Page, largura: number, altura = 1000): Promise<Falsa> {
	const falsa: Falsa = {
		retomada: false,
		antes: [],
		fora: new Set(),
		semAcaoDepoisDeRetomar: false,
		leituras: 0,
		retomadas: [],
	}
	await page.setViewportSize({ width: largura, height: altura })
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }),
	)
	await page.route(/\/hub\/(dono|gerente)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/hub\/(dono|gerente)\/leads(\?.*)?$/, route => {
		falsa.leituras++
		return json(route, fila(falsa))
	})
	await page.route(`${API}/leads/l2/triagem/delegacao`, route => {
		falsa.retomadas.push(route.request().method())
		falsa.retomada = true
		return json(route, { correspondenteId: RODRIGO })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/leads/lista')
	await expect(linha(page, 'Ana Paula Moreira')).toBeVisible()
	// a splash da entrada cobre a tela por um instante: o clique de mouse só vale depois dela
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	return falsa
}

const linha = (page: Page, nome: string) => page.locator('.dwhub-tabela-linha').filter({ hasText: nome })
const maisAcoes = (page: Page, nome: string) =>
	linha(page, nome).getByRole('button', { name: `Mais ações para ${nome}` })
/** O cartão da tabela dentro da região "Leads para recuperar": é ele que rola de lado se a tabela passar (125-D3, o painel saiu). */
const painel = (page: Page) =>
	page.getByRole('region', { name: 'Leads para recuperar' }).locator('.dwhub-lista-da-tela-cartao')
const regiao = (page: Page) => page.locator('[data-slot="regiao-da-lista"]')
/** O botão cheio da linha (`LinkDeAcao destaque`): a célula do nome também leva `data-destaque`, por isso o `button`. */
const CHEIO = 'button[data-destaque="true"]'

const ANA = 'Ana Paula Moreira'
const CARLA = 'Carla Menezes Souza'
const DIEGO = 'Diego Ferreira Rocha'
const ELISA = 'Elisa Prado Nunes'
const FABIO = 'Fábio Antunes Leal'
const GINA = 'Gina Alves Pontes'
const BRUNO = 'Bruno Carvalho Lima'

/** As linhas que têm o ⋯ (a Elisa só tem o botão cheio). */
const COM_MENU = [ANA, CARLA, DIEGO, FABIO, GINA, BRUNO]

/** O botão principal e o rótulo dele em cada linha (a Diego não tem). */
const PRINCIPAIS: Record<string, string | null> = {
	[ANA]: 'Triar',
	[CARLA]: 'Retomar',
	[DIEGO]: null,
	[ELISA]: 'Enviar ao corretor',
	[FABIO]: 'Triar',
	[GINA]: 'Triar',
	[BRUNO]: 'Enviar ao corretor',
}

/** Os itens do ⋯ de cada linha, na ordem da L-2. */
const ITENS: Record<string, string[]> = {
	[ANA]: ['Delegar', 'Redistribuir'],
	[CARLA]: ['Triar'],
	[DIEGO]: ['Redistribuir'],
	[FABIO]: ['Redistribuir'],
	[GINA]: ['Redistribuir'],
	[BRUNO]: ['Triar', 'Delegar', 'Vincular'],
}

async function abrirOMenu(page: Page, nome: string) {
	await clicarComOMouse(page, maisAcoes(page, nome))
	const menu = page.getByRole('menu', { name: `Mais ações para ${nome}` })
	await expect(menu).toBeVisible()
	return menu
}

/** Rola o painel até o fim, onde a coluna de ações está quando a tabela rola de lado: setup, a medida vem depois. */
async function rolarOPainelAoFim(page: Page) {
	await painel(page).evaluate(el => {
		el.scrollLeft = el.scrollWidth
	})
}

/**
 * A prova de clique de um controle (L-374): a caixa visível e com tamanho, o elemento no centro dela é ele ou um
 * filho, e o clique é o do ponteiro (`page.mouse`) nesse centro. A rolagem até ele é setup.
 */
async function clicarComOMouse(page: Page, alvo: Locator) {
	await expect(alvo).toBeVisible()
	await alvo.scrollIntoViewIfNeeded()
	const medir = async () => {
		const caixa = await alvo.boundingBox()
		if (!caixa || caixa.width <= 0 || caixa.height <= 0) throw new Error('o controle não tem caixa')
		const x = caixa.x + caixa.width / 2
		const y = caixa.y + caixa.height / 2
		const quem = await alvo.evaluate(
			(el, ponto) => {
				const topo = document.elementFromPoint(ponto.x, ponto.y)
				return {
					noCentro: topo ? (el.contains(topo) ? 'ele' : `outro: ${topo.tagName} ${topo.className}`) : 'nada',
					doMenu: !!el.closest('[role="menu"]'),
				}
			},
			{ x, y },
		)
		return { x, y, ...quem }
	}
	let ponto = await medir()
	// o botão flutuante da tela (fixo no canto) cobre o que passa por baixo dele ao rolar: rola até o meio da janela
	// e mede de novo. Um item do menu fixo não rola (rolar fecharia o menu): ali o encobrimento é achado.
	if (ponto.noCentro !== 'ele' && !ponto.doMenu) {
		await alvo.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
		ponto = await medir()
	}
	expect(ponto.noCentro, 'o elemento no centro do controle').toBe('ele')
	await page.mouse.click(ponto.x, ponto.y)
}

const elementoAtivo = (page: Page) =>
	page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null)

/** Nada sai da largura da janela: o documento não rola de lado (a medida do encaixe, L-379). */
async function semRolagemLateral(page: Page) {
	const medida = await page.evaluate(() => ({
		rolagem: document.documentElement.scrollWidth,
		janela: document.documentElement.clientWidth,
	}))
	expect(medida.rolagem, `rolagem lateral da página a ${medida.janela} px`).toBeLessThanOrEqual(medida.janela)
}

for (const largura of [1440, 1024, 901]) {
	test(`a ${largura} px o ⋯ e o botão principal de cada linha recebem o clique do mouse`, async ({
		page,
	}) => {
		const falsa = await abrirA02(page, largura)
		await semRolagemLateral(page)

		// o ⋯ de toda linha que o tem: o clique abre o menu (o estado muda no próprio ⋯), o Esc fecha e devolve o foco
		for (const nome of COM_MENU) {
			await rolarOPainelAoFim(page)
			const gatilho = maisAcoes(page, nome)
			await expect(gatilho).toHaveAttribute('aria-expanded', 'false')
			const menu = await abrirOMenu(page, nome)
			await expect(gatilho).toHaveAttribute('aria-expanded', 'true')
			await expect(menu.getByRole('menuitem')).toHaveText(ITENS[nome] ?? [])
			await page.keyboard.press('Escape')
			await expect(gatilho).toHaveAttribute('aria-expanded', 'false')
			await expect(gatilho).toBeFocused()
		}
		// a Elisa não tem ⋯ (a única ação é o botão cheio): a ausência só vale com o ⋯ de outra linha provado acima
		await expect(maisAcoes(page, ELISA)).toHaveCount(0)

		// o botão cheio de cada linha: um só por linha, e o clique abre o que o rótulo promete
		for (const nome of [ANA, CARLA, DIEGO, ELISA, FABIO, GINA, BRUNO]) {
			const rotulo = PRINCIPAIS[nome]
			if (rotulo) await expect(linha(page, nome).locator(CHEIO)).toHaveText(rotulo)
			else await expect(linha(page, nome).locator(CHEIO)).toHaveCount(0)
		}
		await rolarOPainelAoFim(page)
		await clicarComOMouse(page, linha(page, ANA).getByRole('button', { name: 'Triar', exact: true }))
		let dialogo = page.getByRole('dialog', { name: 'Triar lead' })
		await expect(dialogo).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(dialogo).toHaveCount(0)

		await rolarOPainelAoFim(page)
		await clicarComOMouse(page, linha(page, BRUNO).getByRole('button', { name: 'Enviar ao corretor' }))
		dialogo = page.getByRole('dialog', { name: 'Enviar lead' })
		await expect(dialogo).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(dialogo).toHaveCount(0)

		await rolarOPainelAoFim(page)
		await clicarComOMouse(page, linha(page, ELISA).getByRole('button', { name: 'Enviar ao corretor' }))
		await expect(page.getByRole('dialog', { name: 'Enviar lead' })).toBeVisible()
		await page.keyboard.press('Escape')

		// o Retomar não abre diálogo: manda o DELETE da delegação
		await rolarOPainelAoFim(page)
		await clicarComOMouse(page, linha(page, CARLA).getByRole('button', { name: 'Retomar', exact: true }))
		await expect.poll(() => falsa.retomadas).toEqual(['DELETE'])
		await semRolagemLateral(page)
	})
}

test('cada item do ⋯ abre o diálogo certo, e fechar devolve o foco ao ⋯ da linha', async ({ page }) => {
	await abrirA02(page, 1440)

	const casos: { nome: string; item: string; dialogo: string }[] = [
		{ nome: ANA, item: 'Delegar', dialogo: 'Delegar a triagem' },
		{ nome: ANA, item: 'Redistribuir', dialogo: 'Redistribuir lead' },
		{ nome: BRUNO, item: 'Triar', dialogo: 'Triar lead' },
		{ nome: BRUNO, item: 'Delegar', dialogo: 'Delegar a triagem' },
		{ nome: BRUNO, item: 'Vincular', dialogo: 'Vincular ao cliente' },
		{ nome: CARLA, item: 'Triar', dialogo: 'Triar lead' },
		{ nome: DIEGO, item: 'Redistribuir', dialogo: 'Redistribuir lead' },
	]
	for (const { nome, item, dialogo: titulo } of casos) {
		const menu = await abrirOMenu(page, nome)
		await clicarComOMouse(page, menu.getByRole('menuitem', { name: item, exact: true }))
		const dialogo = page.getByRole('dialog', { name: titulo })
		await expect(dialogo, `${item} na linha de ${nome}`).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(dialogo).toHaveCount(0)
		await expect(maisAcoes(page, nome), `o foco volta ao ⋯ de ${nome}`).toBeFocused()
	}
})

test('o ⋯ da A02 não oferece Encerrar, Reabrir, Registrar nem Liberar (são da B02)', async ({ page }) => {
	await abrirA02(page, 1440)
	const menu = await abrirOMenu(page, BRUNO)
	// o menu aberto mostra os itens reais: só então a ausência vale
	await expect(menu.getByRole('menuitem')).toHaveText(['Triar', 'Delegar', 'Vincular'])
	for (const ausente of ['Encerrar', 'Reabrir', 'Registrar contato', 'Liberar']) {
		await expect(menu.getByRole('menuitem', { name: ausente })).toHaveCount(0)
	}
	await expect(menu.locator('[data-perigo]')).toHaveCount(0)
	await expect(
		linha(page, BRUNO).getByRole('button', { name: /^(Encerrar|Reabrir|Registrar|Liberar)/ }),
	).toHaveCount(0)
})

test('Esc fecha o menu e o foco volta ao ⋯ da linha', async ({ page }) => {
	await abrirA02(page, 1440)
	const gatilho = maisAcoes(page, GINA)
	const menu = await abrirOMenu(page, GINA)
	// aberto, o foco está no 1º item (e não no ⋯): é de lá que o Esc o devolve
	await expect(menu.getByRole('menuitem', { name: 'Redistribuir' })).toBeFocused()
	await expect(gatilho).not.toBeFocused()
	await page.keyboard.press('Escape')
	await expect(menu).toHaveCount(0)
	await expect(gatilho).toHaveAttribute('aria-expanded', 'false')
	await expect(gatilho).toBeFocused()
})

/**
 * Abre o ⋯ da linha pelo teclado (o foco e a seta para baixo, que abrem o menu com o foco no 1º item) e devolve o
 * menu e o `scrollLeft` do painel (o foco no ⋯ já o levou até onde a coluna de ações aparece).
 */
async function abrirOMenuPeloTeclado(page: Page, nome: string) {
	await maisAcoes(page, nome).focus()
	await page.keyboard.press('ArrowDown')
	const menu = page.getByRole('menu', { name: `Mais ações para ${nome}` })
	await expect(menu).toBeVisible()
	await expect(menu.getByRole('menuitem').first()).toBeFocused()
	return menu
}

/**
 * A rolagem é a da página: a tabela da A02 cabe no painel em toda largura de 901 a 1440 (o painel é `overflow: hidden`
 * e nunca rola de lado, medido), então a roda do mouse na vertical é a rolagem que fecha o menu fixo ali.
 */
test('rolar com o menu aberto deixa o foco no ⋯ da linha', async ({ page }) => {
	await abrirA02(page, 1280, 600)
	const nome = GINA
	const menu = await abrirOMenuPeloTeclado(page, nome)

	const antes = await page.evaluate(() => window.scrollY)
	// a roda do mouse longe do menu, sobre o nome de outra linha
	const caixa = await linha(page, ANA).boundingBox()
	if (!caixa) throw new Error('a linha não tem caixa')
	await page.mouse.move(Math.max(caixa.x + 60, 10), Math.min(Math.max(caixa.y + caixa.height / 2, 10), 500))
	// o foco no ⋯ já levou a página ao fim: a roda sobe
	await page.mouse.wheel(0, -120)
	await expect.poll(() => page.evaluate(() => window.scrollY), 'a página rolou').toBeLessThan(antes)

	await expect(menu).toHaveCount(0)
	await expect(maisAcoes(page, nome)).toHaveAttribute('aria-expanded', 'false')
	// o foco é o ⋯ da mesma linha: o elemento ativo é "Mais ações para <esta linha>", e não o de outra, nem o <body>
	await expect(maisAcoes(page, nome)).toBeFocused()
	expect(await elementoAtivo(page)).toBe(`Mais ações para ${nome}`)
})

test('redimensionar a janela com o menu aberto o fecha e o foco fica no ⋯ da linha', async ({ page }) => {
	await abrirA02(page, 1280)
	const nome = GINA
	const menu = await abrirOMenuPeloTeclado(page, nome)

	await page.setViewportSize({ width: 1180, height: 1000 })

	await expect(menu).toHaveCount(0)
	await expect(maisAcoes(page, nome)).toHaveAttribute('aria-expanded', 'false')
	await expect(maisAcoes(page, nome)).toBeFocused()
	expect(await elementoAtivo(page)).toBe(`Mais ações para ${nome}`)
})

test('rolar a página com o menu aberto também o fecha e o foco fica no ⋯ da linha', async ({ page }) => {
	await abrirA02(page, 1440, 500)
	const nome = ANA
	const menu = await abrirOMenu(page, nome)
	const antes = await page.evaluate(() => window.scrollY)
	await page.mouse.move(40, 300)
	await page.mouse.wheel(0, 120)
	await expect.poll(() => page.evaluate(() => window.scrollY), 'a página rolou').toBeGreaterThan(antes)
	await expect(menu).toHaveCount(0)
	await expect(maisAcoes(page, nome)).toBeFocused()
})

test('Retomar leva o foco à região da lista', async ({ page }) => {
	const falsa = await abrirA02(page, 1440)
	const regiaoDaLista = regiao(page)

	await clicarComOMouse(page, linha(page, CARLA).getByRole('button', { name: 'Retomar', exact: true }))
	await expect.poll(() => falsa.retomadas).toEqual(['DELETE'])
	// a releitura trouxe a linha sem delegação: o botão que tinha o foco saiu, e o foco não cai no <body>
	await expect(linha(page, CARLA).getByRole('button', { name: 'Retomar', exact: true })).toHaveCount(0)
	await expect(regiaoDaLista).toBeFocused()
	// a linha continua, com as ações de uma lead sem delegação: o ⋯ dela é real
	await expect(maisAcoes(page, CARLA)).toBeVisible()
})

test('Retomar que deixa a linha sem nenhuma ação (o ⋯ também sai) leva o foco à região da lista', async ({
	page,
}) => {
	const falsa = await abrirA02(page, 1440)
	falsa.semAcaoDepoisDeRetomar = true

	await expect(maisAcoes(page, CARLA)).toBeVisible()
	await clicarComOMouse(page, linha(page, CARLA).getByRole('button', { name: 'Retomar', exact: true }))
	await expect.poll(() => falsa.retomadas).toEqual(['DELETE'])
	// a linha segue na lista, mas já sem o botão cheio e sem o ⋯
	await expect(linha(page, CARLA)).toBeVisible()
	await expect(linha(page, CARLA).locator(CHEIO)).toHaveCount(0)
	await expect(maisAcoes(page, CARLA)).toHaveCount(0)
	await expect(regiao(page)).toBeFocused()
})

test('o Triar e o Delegar que tiram a linha da lista devolvem o foco à região', async ({ page }) => {
	const falsa = await abrirA02(page, 1440)
	await page.route(`${API}/leads/l1/triagem`, route => {
		falsa.fora.add('l1')
		return json(route, { triagem: 'NOME_SUJO', triagemDescricao: null, triadaEm: new Date() })
	})
	await page.route(`${API}/leads/l1/triagem/delegacao`, route => {
		falsa.fora.add('l1')
		return json(route, {
			correspondenteId: RODRIGO,
			correspondente: 'Rodrigo Caldas',
			delegadaEm: new Date(),
		})
	})

	// Triar: o botão cheio da linha
	await clicarComOMouse(page, linha(page, ANA).getByRole('button', { name: 'Triar', exact: true }))
	let dialogo = page.getByRole('dialog', { name: 'Triar lead' })
	await dialogo.getByLabel('Resultado').selectOption('NOME_SUJO')
	await clicarComOMouse(page, dialogo.getByRole('button', { name: 'Salvar triagem' }))
	await expect(dialogo).toHaveCount(0)
	await expect(linha(page, ANA)).toHaveCount(0)
	await expect(regiao(page)).toBeFocused()

	// Delegar: pelo ⋯ da linha, que sai com ela
	falsa.fora.delete('l1')
	await page.reload()
	await expect(linha(page, ANA)).toBeVisible()
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	const menu = await abrirOMenu(page, ANA)
	await clicarComOMouse(page, menu.getByRole('menuitem', { name: 'Delegar' }))
	dialogo = page.getByRole('dialog', { name: 'Delegar a triagem' })
	await dialogo.getByLabel('Correspondente').selectOption(RODRIGO)
	await clicarComOMouse(page, dialogo.getByRole('button', { name: 'Delegar', exact: true }))
	await expect(dialogo).toHaveCount(0)
	await expect(linha(page, ANA)).toHaveCount(0)
	await expect(regiao(page)).toBeFocused()
})

test('a lista que relê com o menu aberto: o menu segue o ⋯ da linha, e fecha quando a linha sai', async ({
	page,
}) => {
	await page.clock.install()
	const falsa = await abrirA02(page, 1440)
	const gatilho = maisAcoes(page, GINA)
	const menu = await abrirOMenu(page, GINA)

	/** O menu está colado ao ⋯ (embaixo ou em cima dele, alinhado à direita): não ficou solto sobre outra linha. */
	const idDoMenu = (await menu.getAttribute('id')) ?? ''
	const colado = () =>
		page.evaluate(
			([idDoMenu, nomeDoGatilho]) => {
				const m = document.getElementById(idDoMenu ?? '')?.getBoundingClientRect()
				const g = document.querySelector(`[aria-label="${nomeDoGatilho}"]`)?.getBoundingClientRect()
				if (!m || !g) return null
				return {
					direita: Math.abs(m.right - g.right),
					vertical: Math.min(Math.abs(m.top - g.bottom), Math.abs(m.bottom - g.top)),
				}
			},
			[idDoMenu, `Mais ações para ${GINA}`],
		)
	const dantes = await colado()
	expect(dantes, 'o menu aberto colado ao ⋯').not.toBeNull()
	expect(dantes?.vertical).toBeLessThanOrEqual(12)

	// a leitura traz uma linha nova no topo: o ⋯ da Gina desce, sem rolagem nem redimensionamento
	const yAntes = (await gatilho.boundingBox())?.y ?? 0
	falsa.antes = [lead('l0', 'Zeca Novo Entrante', COM_CAMILA)]
	const leiturasAntes = falsa.leituras
	await page.clock.fastForward(30_000)
	await expect.poll(() => falsa.leituras).toBeGreaterThan(leiturasAntes)
	await expect(linha(page, 'Zeca Novo Entrante')).toBeVisible()
	await expect.poll(async () => (await gatilho.boundingBox())?.y ?? 0, 'o ⋯ desceu').toBeGreaterThan(yAntes)

	// o menu segue o ⋯ (ou fecha): nunca fica solto onde o ⋯ estava
	await expect
		.poll(async () => {
			if ((await menu.count()) === 0) return 'fechou'
			const c = await colado()
			return c && c.vertical <= 12 && c.direita <= 2 ? 'segue' : `solto ${JSON.stringify(c)}`
		})
		.toMatch(/^(segue|fechou)$/)

	// a linha sai da leitura de vez, com o menu aberto (o foco num item ou no ⋯): o menu some e o foco vai à região
	if ((await menu.count()) === 0) await abrirOMenu(page, GINA)
	await expect(page.getByRole('menu', { name: `Mais ações para ${GINA}` })).toBeVisible()
	falsa.fora.add('l6')
	const leiturasDepois = falsa.leituras
	await page.clock.fastForward(30_000)
	await expect.poll(() => falsa.leituras).toBeGreaterThan(leiturasDepois)
	await expect(linha(page, GINA)).toHaveCount(0)
	await expect(page.getByRole('menu')).toHaveCount(0)
	await expect(regiao(page)).toBeFocused()
})

test('o item mais baixo da última linha é clicável a 901', async ({ page }) => {
	// a janela baixa: a última linha fica perto da borda de baixo, e o menu de 3 itens só cabe para cima
	await abrirA02(page, 901, 560)
	const medida = await painel(page).evaluate(el => ({
		rola: el.scrollWidth > el.clientWidth,
		overflowX: getComputedStyle(el).overflowX,
	}))
	// o pré-requisito: o painel recorta o que passa dele, e um menu `absolute` seria cortado
	expect(medida.overflowX, 'o painel recorta a 901').not.toBe('visible')

	// no fim da página sobra o respiro do botão flutuante (maior que o menu): sobe um pouco, até a última linha ficar a
	// ~90 px da borda de baixo da janela, onde o menu de 3 itens não cabe embaixo (e o botão flutuante não a cobre)
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
	await rolarOPainelAoFim(page)
	const gatilho = maisAcoes(page, BRUNO)
	const espaco = () =>
		gatilho.evaluate(el => document.documentElement.clientHeight - el.getBoundingClientRect().bottom)
	const noFim = await espaco()
	await page.evaluate(sobe => window.scrollBy(0, -sobe), Math.max(noFim - 90, 0))
	await expect(gatilho).toBeInViewport()
	const folga = await espaco()

	const menu = await abrirOMenu(page, BRUNO)
	const itens = menu.getByRole('menuitem')
	await expect(itens).toHaveText(['Triar', 'Delegar', 'Vincular'])
	const retangulo = await menu.evaluate(el => {
		const r = el.getBoundingClientRect()
		return {
			esquerda: r.left,
			topo: r.top,
			direita: r.right,
			base: r.bottom,
			altura: r.height,
			janelaL: document.documentElement.clientWidth,
			janelaA: document.documentElement.clientHeight,
			posicao: getComputedStyle(el).position,
		}
	})
	// a medida valeria nada se o menu coubesse embaixo do ⋯: a janela baixa faz o caso valer
	expect(folga, 'o espaço embaixo do ⋯ da última linha é menor que o menu').toBeLessThan(retangulo.altura)

	expect(retangulo.posicao).toBe('fixed')
	expect(retangulo.esquerda, 'esquerda do menu').toBeGreaterThanOrEqual(0)
	expect(retangulo.topo, 'topo do menu').toBeGreaterThanOrEqual(0)
	expect(retangulo.direita, 'direita do menu').toBeLessThanOrEqual(retangulo.janelaL)
	expect(retangulo.base, 'base do menu').toBeLessThanOrEqual(retangulo.janelaA)

	// nenhum item é recortado: o elemento no centro de cada um é o próprio item
	const n = await itens.count()
	for (let i = 0; i < n; i++) {
		const quem = await itens.nth(i).evaluate(el => {
			const r = el.getBoundingClientRect()
			const topo = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
			return { cheio: r.width > 0 && r.height > 0, ele: !!topo && el.contains(topo) }
		})
		expect(quem, `item ${i} do menu`).toMatchObject({ cheio: true, ele: true })
	}

	// o item mais baixo é clicável sem rolar nada: nem a página, nem o painel
	const rolagem = await page.evaluate(() => window.scrollY)
	const painelAntes = await painel(page).evaluate(el => el.scrollLeft)
	await clicarComOMouse(page, itens.last())
	await expect(page.getByRole('dialog', { name: 'Vincular ao cliente' })).toBeVisible()
	expect(await page.evaluate(() => window.scrollY), 'a página não rolou').toBe(rolagem)
	expect(await painel(page).evaluate(el => el.scrollLeft), 'o painel não rolou').toBe(painelAntes)
})

/**
 * 125-BC-fix4: a 2ª linha do nome (origem · WhatsApp · CPF) quebra entre as partes, nunca dentro de uma: a 901 px o
 * CPF mascarado partia no hífen ("•••.318.•••-" e, embaixo, "••"). A Ana e a Gina têm só o CPF na 2ª linha; a Bruno
 * (captura, sem CPF) não o tem, e o controle abaixo é uma linha com origem e CPF juntos, em que a parte que não cabe
 * ao lado da outra desce inteira.
 */
/**
 * 125-D: com o "Selecionar" ligado a caixa de 40 px sai da coluna do nome, que é a que sobra: a 901 px sobravam ~120 px
 * para o CPF inteiro (~126), e ele passava por baixo da Situação. O nome não fica menor que o CPF: o cartão rola de lado.
 */
for (const comSelecao of [false, true])
	test(`o CPF da 2ª linha não quebra no meio a 901${comSelecao ? ', com o Selecionar ligado' : ''}`, async ({
		page,
	}) => {
		const falsa = await abrirA02(page, 901)
		falsa.antes = [
			lead('l0', 'Heitor Nogueira de Albuquerque Cavalcanti Filho', {
				...COM_CAMILA,
				origem: 'INSTAGRAM',
				cpf: '•••.702.•••-••',
			}),
		]
		await page.reload()
		await expect(linha(page, 'Heitor')).toBeVisible()
		await expect(page.locator('.dwhub-splash')).toHaveCount(0)
		if (comSelecao) {
			await page.getByRole('button', { name: 'Selecionar' }).click()
			await expect(page.getByRole('checkbox').first()).toBeVisible()
		}

		const cpfs = await page.locator('[data-slot="cpf-do-lead"]').evaluateAll(els =>
			els.map(el => {
				const partes = [...el.getClientRects()]
				const origem = el
					.closest('[data-slot="segunda-linha"]')
					?.querySelector('[data-slot="origem-do-lead"]')
				return {
					texto: (el.textContent ?? '').trim(),
					linhas: partes.length,
					direita: Math.max(...partes.map(r => r.right)),
					// a coluna ao lado começa depois do `gap` da linha: o CPF inteiro pode passar da célula dele, nunca dela
					proximaColuna: el.closest('td')?.nextElementSibling?.getBoundingClientRect().left ?? 0,
					abaixoDaOrigem: origem
						? partes.every(r => r.top >= origem.getBoundingClientRect().bottom - 1)
						: null,
				}
			}),
		)
		// a prova só vale com CPF para medir: o da Heitor (junto da origem) e os das linhas sem origem
		expect(cpfs.length, 'CPFs na 2ª linha').toBeGreaterThanOrEqual(4)
		expect(cpfs.filter(c => c.abaixoDaOrigem !== null).length, 'CPF junto da origem').toBeGreaterThan(0)
		const falhas: string[] = []
		for (const c of cpfs) {
			if (c.linhas !== 1) falhas.push(`${c.texto}: ${c.linhas} pedaços de linha, quebrou no meio`)
			if (c.direita > c.proximaColuna)
				falhas.push(`${c.texto}: termina em ${c.direita}, na coluna ao lado (${c.proximaColuna})`)
			// o que não cabe ao lado da origem desce inteiro para a linha de baixo, com o "·" ficando na de cima
			if (c.abaixoDaOrigem === false) falhas.push(`${c.texto}: ficou na linha da origem e não cabe nela`)
		}
		expect(falhas).toEqual([])
	})

/**
 * 125-BC-fix6: o WhatsApp da 2ª linha do nome (B04, A02 da captura, D04/A03) segue a linha de base e a altura de linha
 * do texto dela. O link da `main` é um `inline-flex` com o ícone de 17 px: dentro da 2ª linha de 14 px a linha de base
 * do link passava a ser a do ícone, o texto "WhatsApp" subia ~4 px e a linha da tabela saía com 70 px contra 66 no pen.
 * O par da prova é o mesmo lead com e sem cliente (sem cliente a 2ª linha leva o WhatsApp), com a origem e o CPF ao
 * lado: o texto do link fica na linha de base do CPF vizinho, e a linha da tabela tem a altura da que não o tem.
 */
test('a 1440 o WhatsApp da 2ª linha fica na linha de base do texto', async ({ page }) => {
	const falsa = await abrirA02(page, 1440)
	const igual = { origem: 'INSTAGRAM', cpf: '•••.702.•••-••', estado: 'CONTATO_PENDENTE', ...COM_CAMILA }
	falsa.antes = [
		lead('l0a', 'Patrícia Com Whatsapp', { ...igual, clienteId: null }),
		lead('l0b', 'Patrícia Sem Whatsapp', igual),
	]
	await page.reload()
	await expect(linha(page, 'Patrícia Com Whatsapp')).toBeVisible()
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)

	const medida = async (nome: string) =>
		linha(page, nome).evaluate(tr => {
			// o texto de uma parte da 2ª linha: o fundo da caixa do texto (mesma fonte, mesmo corpo) é o da linha de base
			const fundoDoTexto = (no: Element | null) => {
				const texto = [...(no?.childNodes ?? [])]
					.reverse()
					.find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
				if (!texto) return null
				const faixa = document.createRange()
				faixa.selectNodeContents(texto)
				return faixa.getBoundingClientRect().bottom
			}
			const segunda = tr.querySelector('[data-slot="segunda-linha"]')
			return {
				linha: tr.getBoundingClientRect().height,
				segunda: segunda?.getBoundingClientRect().height ?? null,
				larguraDaCelula: tr.querySelector('td')?.getBoundingClientRect().width,
				link: fundoDoTexto(tr.querySelector('.dwhub-link-whatsapp')),
				cpf: fundoDoTexto(tr.querySelector('[data-slot="cpf-do-lead"]')),
			}
		})
	const com = await medida('Patrícia Com Whatsapp')
	const sem = await medida('Patrícia Sem Whatsapp')

	expect(com.link, 'o link do WhatsApp na 2ª linha da captura').not.toBeNull()
	expect(sem.link, 'o lead com cliente não leva o WhatsApp').toBeNull()
	expect(
		Math.abs((com.link ?? 0) - (com.cpf ?? 0)),
		`o texto do WhatsApp (${com.link}) e o CPF (${com.cpf})`,
	).toBeLessThanOrEqual(1)
	expect(
		Math.abs((com.segunda ?? 0) - (sem.segunda ?? 0)),
		`a 2ª linha com (${com.segunda}) e sem (${sem.segunda}), célula de ${com.larguraDaCelula}`,
	).toBeLessThanOrEqual(1)
	expect(
		Math.abs(com.linha - sem.linha),
		`a linha da tabela com (${com.linha}) e sem (${sem.linha}) o WhatsApp`,
	).toBeLessThanOrEqual(1)
})

/**
 * 125-BC-fix7: o ponto da triagem na 2ª linha da Situação é uma forma de tamanho fixo (o `::before` de 7 px do selo), não
 * o caractere "●" de texto: o glifo vinha de outra fonte, 12 px na caixa do pen e 6 px no Chrome, e a linha da tabela
 * saía com 77 px contra 78 do pen (a soma estourava nas linhas 6 e 7 do `usvJ9`). A prova é a altura da 2ª linha da
 * Situação, a mesma nas linhas sem triagem (Ana, "Não triado") e com ela (Diego, Fábio, Gina, Elisa) e a da 2ª linha
 * só de texto do nome da própria linha (o CPF, que não tem ponto): o ponto não muda a altura de linha nenhuma.
 */
test('a 1440 a 2ª linha da Situação tem a mesma altura com e sem triagem', async ({ page }) => {
	await abrirA02(page, 1440)
	const sem = [ANA]
	const com = [DIEGO, ELISA, FABIO, GINA]
	const medida = async (nome: string) =>
		linha(page, nome).evaluate(tr => ({
			situacao: tr
				.querySelector('td[data-papel="estado"] [data-slot="segunda-linha"]')
				?.getBoundingClientRect().height,
			ponto: (() => {
				const ponto = tr.querySelector('.dwhub-triagem-ponto')
				if (!ponto) return null
				const forma = getComputedStyle(ponto, '::before')
				return { texto: ponto.textContent, forma: `${forma.width} x ${forma.height}` }
			})(),
			doNome: tr.querySelector('td[data-papel="titulo"] [data-slot="segunda-linha"]')?.getBoundingClientRect()
				.height,
		}))
	const medidas = new Map<string, Awaited<ReturnType<typeof medida>>>()
	for (const nome of [...sem, ...com]) medidas.set(nome, await medida(nome))

	const ana = medidas.get(ANA)
	expect(ana?.situacao, 'a 2ª linha da Situação da Ana (sem triagem)').toBeGreaterThan(0)
	for (const nome of com) {
		const m = medidas.get(nome)
		expect(
			Math.abs((m?.situacao ?? 0) - (ana?.situacao ?? 0)),
			`${nome} (com triagem) ${m?.situacao} px contra a Ana (sem) ${ana?.situacao} px`,
		).toBeLessThanOrEqual(1)
	}
	for (const [nome, m] of medidas) {
		// meio pixel, não um: o glifo "●" de outra fonte crescia a linha em 1 px, e era isso que o 1 px de folga deixava passar
		expect(
			Math.abs((m.situacao ?? 0) - (m.doNome ?? 0)),
			`${nome}: a 2ª linha da Situação ${m.situacao} px contra a do nome ${m.doNome} px (só texto)`,
		).toBeLessThanOrEqual(0.5)
		// o ponto é uma forma de 7 px (o `::before`), não um caractere: sem texto, e aria-hidden
		expect(m.ponto, `${nome}: o ponto da triagem`).toEqual({ texto: '', forma: '7px x 7px' })
	}
})

/**
 * O controle do fix6: o link de WhatsApp fora da 2ª linha do nome (a coluna CONTATO do follow-up mensal) segue com o
 * tamanho do pen (GEpDd): texto 16 px (`--texto-3`), ícone de 17 px, `inline-flex`.
 */
test('o link do WhatsApp fora da 2ª linha mantém o tamanho do pen', async ({ page }) => {
	await abrirA02(page, 1440)
	await page.route(`${API}/follow-ups`, route =>
		json(route, {
			itens: [
				{
					id: 'f1',
					clienteId: 'c1',
					cliente: 'Jéssica Oliveira',
					telefone: '83999124477',
					motivo: 'CREDITO_CONDICIONADO',
					condicao: 'Entrada de 20%',
					proximoContatoEm: '2026-10-30',
					situacao: 'HOJE',
					contatos: 0,
					ultimoContatoEm: null,
					corretor: { id: RODRIGO, nome: 'Rodrigo Caldas' },
					daCarteira: true,
				},
			],
			contagem: { total: 1, hoje: 1, atrasados: 0 },
		}),
	)
	await page.goto('/dwhub/follow-ups')
	const link = page.locator('.dwhub-tabela-linha').getByRole('link', { name: 'WhatsApp' })
	await expect(link).toBeVisible()
	const m = await link.evaluate(el => ({
		dentroDaSegundaLinha: !!el.closest('[data-slot="segunda-linha"]'),
		display: getComputedStyle(el).display,
		fonte: getComputedStyle(el).fontSize,
		icone: el.querySelector('svg')?.getBoundingClientRect().width,
	}))
	expect(m).toEqual({ dentroDaSegundaLinha: false, display: 'inline-flex', fonte: '16px', icone: 17 })
})

test('o clique no contêiner do menu não navega', async ({ page }) => {
	await abrirA02(page, 1440)

	// o controle da prova, primeiro: a linha navega quando se clica fora de qualquer controle dela (e a rota do
	// cliente compila agora, não durante a medida). O tempo que a navegação levou é o prazo da espera abaixo.
	const cpf = linha(page, ANA).locator('[data-slot="cpf-do-lead"]')
	await expect(cpf).toBeVisible()
	const inicio = Date.now()
	await cpf.click()
	// a 1ª navegação compila a rota do cliente no next dev
	await expect(page).toHaveURL(/\/dwhub\/clientes\/cliente-l1$/, { timeout: 20_000 })
	const levou = Date.now() - inicio
	await page.goBack()
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
	await expect(linha(page, ANA)).toBeVisible()
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)

	const menu = await abrirOMenu(page, ANA)
	await expect(menu.getByRole('menuitem')).toHaveText(['Delegar', 'Redistribuir'])
	const caixa = await menu.boundingBox()
	if (!caixa) throw new Error('o menu não tem caixa')
	// a borda esquerda do menu, no respiro dele: o elemento ali é o contêiner, e não um item
	const x = caixa.x + 2
	const y = caixa.y + caixa.height / 2
	const alvo = await page.evaluate(
		([px, py]) => {
			const el = document.elementFromPoint(px ?? 0, py ?? 0)
			return el?.getAttribute('role') ?? el?.tagName
		},
		[x, y],
	)
	expect(alvo, 'o elemento na borda do menu').toBe('menu')
	await page.mouse.click(x, y)
	// a rota, já compilada, navegou em `levou` ms: espera o dobro (no mínimo 1,5 s) e a URL tem de continuar a da lista
	const navegou = await page.waitForURL(/\/dwhub\/clientes\//, { timeout: Math.max(1500, levou * 2) }).then(
		() => true,
		() => false,
	)
	expect(navegou, 'o clique no contêiner do menu navegou pela linha').toBe(false)
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
	await expect(menu).toBeVisible()
})

test('a 390 o cartão mostra a ação cheia e o ⋯ embaixo, os dois com 44 px de toque', async ({ page }) => {
	await abrirA02(page, 390)
	await semRolagemLateral(page)
	const nome = ANA
	const dela = linha(page, nome)
	const cheio = dela.locator(CHEIO)
	const gatilho = maisAcoes(page, nome)
	await expect(cheio).toHaveText('Triar')
	await expect(gatilho).toBeVisible()

	const m = await dela.evaluate(el => {
		const r = (e: Element | null) => e?.getBoundingClientRect()
		const cartao = r(el)
		const cheioR = r(el.querySelector('button[data-destaque="true"]'))
		const gatilhoR = r(el.querySelector('[data-slot="menu-da-linha"]'))
		const titulo = r(el.querySelector('td[data-papel="titulo"]'))
		const estado = r(el.querySelector('td[data-papel="estado"]'))
		return { cartao, cheioR, gatilhoR, titulo, estado }
	})
	if (!m.cartao || !m.cheioR || !m.gatilhoR || !m.titulo || !m.estado)
		throw new Error('faltou uma caixa do cartão')
	// os dois com 44 px de toque
	expect(m.cheioR.height, 'altura da ação cheia').toBeGreaterThanOrEqual(44)
	expect(m.gatilhoR.height, 'altura do ⋯').toBeGreaterThanOrEqual(44)
	expect(m.gatilhoR.width, 'largura do ⋯').toBeGreaterThanOrEqual(44)
	// embaixo: abaixo do título e da situação do cartão
	expect(m.cheioR.top, 'a ação cheia embaixo do título').toBeGreaterThanOrEqual(m.titulo.bottom - 1)
	expect(m.cheioR.top, 'a ação cheia embaixo da situação').toBeGreaterThanOrEqual(m.estado.bottom - 1)
	expect(m.gatilhoR.top, 'o ⋯ embaixo da situação').toBeGreaterThanOrEqual(m.estado.bottom - 1)
	// cada um na própria vaga: dentro do cartão e sem cobrir o outro
	for (const caixa of [m.cheioR, m.gatilhoR]) {
		expect(caixa.left).toBeGreaterThanOrEqual(m.cartao.left - 1)
		expect(caixa.right).toBeLessThanOrEqual(m.cartao.right + 1)
		expect(caixa.bottom).toBeLessThanOrEqual(m.cartao.bottom + 1)
	}
	const sobrepoe =
		m.cheioR.left < m.gatilhoR.right - 1 &&
		m.gatilhoR.left < m.cheioR.right - 1 &&
		m.cheioR.top < m.gatilhoR.bottom - 1 &&
		m.gatilhoR.top < m.cheioR.bottom - 1
	expect(sobrepoe, 'a ação cheia e o ⋯ não se cobrem').toBe(false)

	// o clique de verdade nos dois: o ⋯ abre o menu, que cabe na janela e tem itens de 44 px; a ação cheia abre o diálogo
	const menu = await abrirOMenu(page, nome)
	const retangulo = await menu.evaluate(el => {
		const r = el.getBoundingClientRect()
		return { esquerda: r.left, direita: r.right, topo: r.top, base: r.bottom }
	})
	expect(retangulo.esquerda).toBeGreaterThanOrEqual(0)
	expect(retangulo.direita).toBeLessThanOrEqual(390)
	expect(retangulo.topo).toBeGreaterThanOrEqual(0)
	const alturas = await menu
		.getByRole('menuitem')
		.evaluateAll(els => els.map(el => el.getBoundingClientRect().height))
	for (const altura of alturas) expect(altura, 'altura de um item do menu').toBeGreaterThanOrEqual(44)
	await clicarComOMouse(page, menu.getByRole('menuitem', { name: 'Delegar' }))
	await expect(page.getByRole('dialog', { name: 'Delegar a triagem' })).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(gatilho).toBeFocused()
	await clicarComOMouse(page, cheio)
	await expect(page.getByRole('dialog', { name: 'Triar lead' })).toBeVisible()
	await page.keyboard.press('Escape')
	await semRolagemLateral(page)
})

test('a 390 cada cartão cabe na própria vaga e a faixa de urgência está só na linha urgente', async ({
	page,
}) => {
	await abrirA02(page, 390)
	await semRolagemLateral(page)
	const cartoes = await page.locator('.dwhub-tabela-linha').evaluateAll(els => {
		const larguraDaJanela = document.documentElement.clientWidth
		return els.map(el => {
			const r = el.getBoundingClientRect()
			const estouram = [...el.querySelectorAll('*')].filter(f => {
				const c = f.getBoundingClientRect()
				return c.width > 0 && c.right > r.right + 1
			}).length
			return {
				texto: (el.textContent ?? '').slice(0, 24),
				left: r.left,
				right: r.right,
				top: r.top,
				bottom: r.bottom,
				larguraDaJanela,
				estouram,
				urgente: el.hasAttribute('data-urgente'),
			}
		})
	})
	expect(cartoes).toHaveLength(7)
	let anterior = Number.NEGATIVE_INFINITY
	for (const c of cartoes) {
		expect(c.left, `${c.texto}: esquerda`).toBeGreaterThanOrEqual(0)
		expect(c.right, `${c.texto}: direita`).toBeLessThanOrEqual(c.larguraDaJanela)
		expect(c.estouram, `${c.texto}: descendentes fora do cartão`).toBe(0)
		// sem sobreposição com o cartão de cima
		expect(c.top, `${c.texto}: cobre o cartão de cima`).toBeGreaterThanOrEqual(anterior - 1)
		anterior = c.bottom
	}
	expect(cartoes.filter(c => c.urgente).map(c => c.texto.slice(0, 5))).toEqual(['Bruno'])
})

/** A cor de `--danger`, lida do `:root` no próprio teste e já calculada (o `box-shadow` computado vem em `rgb()`). */
const corDoDanger = (page: Page) =>
	page.evaluate(() => {
		const el = document.createElement('i')
		el.style.color = 'var(--danger)'
		document.body.append(el)
		const cor = getComputedStyle(el).color
		el.remove()
		return cor
	})

/** Cada linha: urgente ou não, o `box-shadow` calculado e o texto. */
const linhasMedidas = (page: Page) =>
	page.locator('.dwhub-tabela-linha').evaluateAll(els =>
		els.map(el => ({
			texto: el.textContent ?? '',
			urgente: el.hasAttribute('data-urgente'),
			sombra: getComputedStyle(el).boxShadow,
			selos: [...el.querySelectorAll('.dwhub-selo')].map(s => (s.textContent ?? '').trim()),
		})),
	)

for (const largura of [1440, 901]) {
	test(`a linha urgente mostra a faixa e o prazo era a ${largura}`, async ({ page }) => {
		await abrirA02(page, largura)
		const danger = await corDoDanger(page)
		expect(danger, 'o --danger lido do :root').toMatch(/^rgb\(/)

		const urgente = linha(page, BRUNO)
		await expect(urgente).toHaveAttribute('data-urgente', '')
		// a 2ª linha da espera: "prazo era N d" (o prazo da fixture é 2 d)
		await expect(urgente.locator('[data-slot="espera-vencida"]')).toHaveText('4 d')
		await expect(urgente.locator('.dwhub-prazo-era')).toHaveText('prazo era 2 d')
		// nenhuma linha diz "Vencendo o prazo" (L-4: o selo é o do estado)
		await expect(page.locator('.dwhub-tabela-linha').getByText(/Vencendo o prazo/i)).toHaveCount(0)

		// a faixa: o `box-shadow` calculado da linha urgente traz a cor de --danger, e as outras linhas não
		const linhas = await linhasMedidas(page)
		expect(linhas).toHaveLength(7)
		for (const l of linhas) {
			if (l.texto.includes('Bruno')) expect(l.sombra, 'faixa da linha urgente').toContain(danger)
			else {
				expect(l.urgente, `${l.texto.slice(0, 12)} não é urgente`).toBe(false)
				expect(l.sombra, `${l.texto.slice(0, 12)} sem faixa`).not.toContain(danger)
			}
		}
	})

	test(`a linha urgente mantém o selo do estado a ${largura}`, async ({ page }) => {
		await abrirA02(page, largura)
		// o estado real do Bruno na fixture é CONTATO_PENDENTE, e ele é o único urgente
		const urgente = linha(page, BRUNO)
		await expect(urgente).toHaveAttribute('data-urgente', '')
		const selo = urgente.locator('.dwhub-selo')
		await expect(selo).toHaveText('Contato pendente')
		await expect(selo).toHaveAttribute('data-tom', 'warn')
		// o subtítulo e o indicador da tela dizem "vencendo o prazo": a ausência vale para as linhas da lista
		await expect(page.locator('.dwhub-tabela-linha').getByText(/Vencendo o prazo/i)).toHaveCount(0)
		// outra linha com o mesmo estado, sem urgência, tem o mesmo selo: o prazo não troca o rótulo
		await expect(linha(page, GINA).locator('.dwhub-selo')).toHaveText('Contato pendente')
		await expect(linha(page, GINA)).not.toHaveAttribute('data-urgente', '')
	})
}

/**
 * As capturas e as cores calculadas, para olhar: só roda com `B3C_CAPTURAS=<pasta>` (a prova a olho da task, fora do
 * repositório). O que fica no JSON é o estilo calculado de cada sinal de cor da linha.
 */
for (const largura of [901, 1440]) {
	test(`capturas das cores da linha a ${largura}`, async ({ page }) => {
		const pasta = process.env.B3C_CAPTURAS
		test.skip(!pasta, 'só com B3C_CAPTURAS')
		if (!pasta) return
		mkdirSync(pasta, { recursive: true })
		{
			await abrirA02(page, largura, 1100)
			await page.mouse.move(0, 0)
			await page.screenshot({ path: `${pasta}/a02-${largura}.png`, fullPage: true })
			const cores = await page.evaluate(() => {
				const estilo = (el: Element | null) => {
					if (!el) return null
					const s = getComputedStyle(el)
					return { color: s.color, boxShadow: s.boxShadow, background: s.backgroundColor }
				}
				const linhas = [...document.querySelectorAll('.dwhub-tabela-linha')]
				return {
					pontos: [...document.querySelectorAll('[data-slot="triagem-do-lead"]')].map(el => ({
						linha: (el.closest('.dwhub-tabela-linha')?.textContent ?? '').slice(0, 14),
						tom: el.getAttribute('data-tom'),
						texto: (el.textContent ?? '').trim(),
						ponto: estilo(el.querySelector('.dwhub-triagem-ponto')),
						rotulo: estilo(el),
					})),
					envio: estilo(document.querySelector('[data-slot="envio-aguardando"]')),
					envioTexto: document.querySelector('[data-slot="envio-aguardando"]')?.textContent,
					prazoEra: estilo(document.querySelector('[data-slot="segunda-linha"].dwhub-prazo-era')),
					prazoEraTexto: document.querySelector('.dwhub-prazo-era')?.textContent,
					espera: estilo(document.querySelector('[data-slot="espera-vencida"]')),
					urgentes: linhas.map(l => ({
						linha: (l.textContent ?? '').slice(0, 14),
						urgente: l.hasAttribute('data-urgente'),
						faixa: getComputedStyle(l).boxShadow,
						borda: getComputedStyle(l.querySelector('td') ?? l).borderLeftColor,
					})),
				}
			})
			writeFileSync(`${pasta}/cores-${largura}.json`, JSON.stringify(cores, null, 2))
		}
	})
}
