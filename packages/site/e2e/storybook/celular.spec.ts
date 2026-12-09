import { expect, type Page, test } from '@playwright/test'

/**
 * Celular e telas estreitas (supertask de 29/09, frente N2; anexo B, itens 10 a 14).
 *
 * Roda sobre o Storybook estático (`playwright.celular.config.ts`): cada tela do percurso da
 * reunião, em todas as stories que ela tem, a 390 px (celular) e a 768 px (tablet em pé).
 * As stories são lidas do `index.json` do build, então uma story nova de uma dessas telas entra
 * no teste sem mexer aqui.
 */

/** As telas do percurso da reunião (seção 1 da spec), pelo código do título da story. */
const TELAS = ['B01', 'B04', 'B16', 'B08', 'B09', 'B07', 'B10', 'B14', 'C01', 'C02', 'C03', 'C04', 'C05']

/** Diálogos do percurso, mais o B05 (reagendar), que o anexo B cita a 390×667. */
const TELAS_COM_DIALOGO = [...TELAS, 'B05']

const LARGURAS = [390, 768]

interface Entrada {
	id: string
	title: string
	type: string
}

async function storiesDe(page: Page, codigos: string[]): Promise<Entrada[]> {
	const resposta = await page.request.get('/index.json')
	const { entries } = (await resposta.json()) as { entries: Record<string, Entrada> }
	return Object.values(entries).filter(
		e =>
			e.type === 'story' &&
			codigos.some(codigo => new RegExp(`^${codigo}[ –]`).test(e.title.split('/').at(-1) ?? '')),
	)
}

async function abrir(page: Page, id: string) {
	await page.goto(`/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`, { waitUntil: 'networkidle' })
	await page.evaluate(() => document.fonts.ready)
	await expect(page.locator('#storybook-root > *').first()).toBeAttached()
}

async function medir(page: Page, codigo: string, largura: number) {
	await page.setViewportSize({ width: largura, height: 800 })
	const stories = await storiesDe(page, [codigo])
	expect(stories.length, `nenhuma story com o código ${codigo}`).toBeGreaterThan(0)

	const falhas: string[] = []
	for (const story of stories) {
		await abrir(page, story.id)
		const medida = await page.evaluate(() => ({
			rolagem: document.documentElement.scrollWidth,
			janela: window.innerWidth,
			// a coluna principal de um detalhe ia a 0 px (item 10)
			colunasEstreitas: [...document.querySelectorAll('.dwhub-coluna')].filter(
				coluna => coluna.getBoundingClientRect().width < 200,
			).length,
		}))
		if (medida.rolagem > medida.janela)
			falhas.push(`${story.id}: scrollWidth ${medida.rolagem} > ${medida.janela}`)
		if (medida.colunasEstreitas > 0)
			falhas.push(`${story.id}: ${medida.colunasEstreitas} coluna(s) com menos de 200 px`)
	}
	expect(falhas).toEqual([])
}

for (const codigo of TELAS) {
	for (const largura of LARGURAS) {
		test(`${codigo} a ${largura} px não rola de lado e nenhuma coluna some`, async ({ page }) => {
			await medir(page, codigo, largura)
		})
	}
}

// task 118: a ação "Atender como corretor" tinha `flex-shrink: 0` e deixava 53 px para o texto do cartão
test('A02 a 390 px: o cartão dos envios para a gerente não espreme o texto', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 })
	await abrir(page, 'hub-gerente-a02-leads-para-recuperar--envios-para-voce')
	const copy = page.locator('[data-slot="envios-para-voce"] .dwhub-cartao-pre-aprovacoes-copy')
	expect((await copy.boundingBox())?.width ?? 0).toBeGreaterThan(200)
})

/**
 * Task 91 (reunião de 08/10): toda lista do Hub vira cartões abaixo de 900 px. A medida acima é a da
 * página; a tabela rolava de lado por dentro dela (item 11) sem a página passar da janela. Aqui a régua
 * é a própria tabela: nada dela fica escondido para o lado.
 */
// a A10 (unidades) saiu com a task 93 (`a9667a95`): o estoque não tem mais unidade (task 100)
const LISTAS = ['A02', 'A07', 'A09', 'A15', 'B02', 'B04', 'C01', 'D03', 'D04']

for (const codigo of LISTAS) {
	test(`${codigo} a 390 px: a lista é de cartões e não rola de lado`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 800 })
		const stories = await storiesDe(page, [codigo])
		expect(stories.length, `nenhuma story com o código ${codigo}`).toBeGreaterThan(0)

		const falhas: string[] = []
		for (const story of stories) {
			await abrir(page, story.id)
			const medida = await page.evaluate(() => ({
				pagina: document.documentElement.scrollWidth,
				tabelas: [...document.querySelectorAll('table.dwhub-tabela')].map(tabela => ({
					rola: tabela.scrollWidth > tabela.clientWidth + 1,
					// o cartão, medido por posição (task 125-C1c): o `flex-direction: column` da linha continua
					// verdadeiro na grade do cartão com papéis, mesmo com a ação ao lado do título. O título vem
					// acima das outras células (o número, na grade, fica ao lado dele) e a ação, abaixo de todas
					empilhada: [...tabela.querySelectorAll('tr.dwhub-tabela-linha')].every(linha => {
						const titulo = linha.querySelector(':scope > td[data-titulo]')
						if (!titulo) return true
						const caixa = (el: Element) => el.getBoundingClientRect()
						const outras = [
							...linha.querySelectorAll(':scope > td:not([data-titulo], [data-marcador])'),
						].filter(el => caixa(el).height > 0 && el.getAttribute('data-papel') !== 'numero')
						const acao = linha.querySelector(':scope > td[data-acoes]')
						return (
							outras.every(el => caixa(el).top >= caixa(titulo).bottom - 1) &&
							(!acao ||
								caixa(acao).height === 0 ||
								outras.every(el => caixa(acao).bottom >= caixa(el).bottom - 1))
						)
					}),
				})),
			}))
			if (medida.pagina > 390) falhas.push(`${story.id}: a página tem ${medida.pagina} px`)
			medida.tabelas.forEach((tabela, i) => {
				if (tabela.rola) falhas.push(`${story.id}: a tabela ${i + 1} rola de lado`)
				if (!tabela.empilhada) falhas.push(`${story.id}: a tabela ${i + 1} não virou cartões`)
			})
		}
		expect(falhas).toEqual([])
	})
}

/**
 * Task 125-C1c: a ação do cartão fica abaixo do título, medida por posição. A A02 e a B02 declaram a coluna de
 * ação (`data-papel="acao"`): em cada linha que tem a ação, ela começa depois do fim do título e termina depois de
 * todas as outras células. A prova só vale se alguma linha tem ação.
 */
for (const codigo of ['A02', 'B02']) {
	for (const largura of LARGURAS) {
		test(`${codigo} a ${largura} px: a ação do cartão fica abaixo do título`, async ({ page }) => {
			await page.setViewportSize({ width: largura, height: 800 })
			const stories = await storiesDe(page, [codigo])
			expect(stories.length, `nenhuma story com o código ${codigo}`).toBeGreaterThan(0)
			let linhasComAcao = 0
			const falhas: string[] = []
			for (const story of stories) {
				await abrir(page, story.id)
				const linhas = await page.evaluate(() =>
					[...document.querySelectorAll('tr.dwhub-tabela-linha')].flatMap(linha => {
						const titulo = linha.querySelector(':scope > td[data-papel="titulo"]')
						const acao = linha.querySelector(':scope > td[data-papel="acao"]')
						if (!titulo || !acao || acao.getBoundingClientRect().height === 0) return []
						const outras = [...linha.querySelectorAll(':scope > td[data-papel]')]
							.filter(el => el !== acao)
							.map(el => el.getBoundingClientRect())
							.filter(caixa => caixa.height > 0)
						return [
							{
								titulo: (titulo.textContent ?? '').slice(0, 30),
								acaoTopo: acao.getBoundingClientRect().top,
								acaoBase: acao.getBoundingClientRect().bottom,
								tituloBase: titulo.getBoundingClientRect().bottom,
								outrasBase: Math.max(...outras.map(caixa => caixa.bottom)),
							},
						]
					}),
				)
				linhasComAcao += linhas.length
				for (const l of linhas) {
					if (l.acaoTopo < l.tituloBase - 1)
						falhas.push(
							`${story.id} · ${l.titulo}: a ação começa em ${l.acaoTopo}, o título termina em ${l.tituloBase}`,
						)
					if (l.acaoBase < l.outrasBase - 1)
						falhas.push(
							`${story.id} · ${l.titulo}: a ação termina em ${l.acaoBase}, acima de outra célula (${l.outrasBase})`,
						)
				}
			}
			expect(linhasComAcao, `${codigo}: linhas com ação nas stories`).toBeGreaterThan(0)
			expect(falhas).toEqual([])
		})
	}
}

/**
 * Abas com busca ao lado vazavam no desktop estreito (item 69): A07 a 1280 px, B02 e D04 a 1024.
 * A A07 a 1024 ficava de fora: a navbar do administrador, com cinco áreas e a ação, não cabia ali. Desde
 * a task 47 a navbar vira gaveta quando não cabe, e a A07 a 1024 entra. A navbar real de cada papel, com
 * a busca e o sino, é medida no app em `e2e/navbar-a-1024.spec.ts`.
 */
for (const [codigo, largura] of [
	['A07', 1280],
	['A07', 1024],
	['B02', 1024],
	['D04', 1024],
] as const) {
	test(`${codigo} a ${largura} px: abas e busca não vazam`, async ({ page }) => {
		await medir(page, codigo, largura)
	})
}

/** Telas em que o teste exige ao menos um diálogo: o novo lead da B01, o B05 reagendando e os da B08. */
const DIALOGO_OBRIGATORIO = new Set(['B01', 'B05', 'B08'])

for (const codigo of TELAS_COM_DIALOGO) {
	test(`${codigo}: o diálogo a 390×667 mostra o rodapé com os botões`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 667 })
		const falhas: string[] = []
		let dialogos = 0
		for (const story of await storiesDe(page, [codigo])) {
			await abrir(page, story.id)
			const rodape = page.locator('[role="dialog"] .dwhub-dialogo-rodape')
			if ((await rodape.count()) === 0) continue
			dialogos++
			const caixa = await rodape.boundingBox()
			if (!caixa || caixa.y < 0 || caixa.y + caixa.height > 667)
				falhas.push(`${story.id}: rodapé fora da janela (${JSON.stringify(caixa)})`)
			for (const botao of await rodape.locator('button').all()) {
				const b = await botao.boundingBox()
				if (!b || b.x < 0 || b.x + b.width > 390) falhas.push(`${story.id}: botão do rodapé cortado`)
			}
		}
		if (DIALOGO_OBRIGATORIO.has(codigo)) expect(dialogos).toBeGreaterThan(0)
		expect(falhas).toEqual([])
	})
}

/**
 * No desktop o corpo do diálogo não rolava (a rolagem era só do celular), e o "Novo lead" e a B03 com
 * origem e observação passavam da janela de 900 px: o botão ficava fora, sem rolagem (revisar-pr da
 * origem do lead, task 18). 1440×900 é a janela de um notebook comum.
 */
for (const codigo of ['B01', 'B02']) {
	test(`${codigo}: o diálogo a 1440×900 mostra o rodapé com os botões`, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 })
		const falhas: string[] = []
		let dialogos = 0
		for (const story of await storiesDe(page, [codigo])) {
			await abrir(page, story.id)
			const rodape = page.locator('[role="dialog"] .dwhub-dialogo-rodape')
			if ((await rodape.count()) === 0) continue
			dialogos++
			const caixa = await rodape.boundingBox()
			if (!caixa || caixa.y < 0 || caixa.y + caixa.height > 900)
				falhas.push(`${story.id}: rodapé fora da janela (${JSON.stringify(caixa)})`)
		}
		expect(dialogos).toBeGreaterThan(0)
		expect(falhas).toEqual([])
	})
}

test('a 390 px, a ação que não cria leva o próprio ícone ao botão flutuante, nunca o "+"', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 667 })
	const c06 = (await storiesDe(page, ['C06'])).find(e => e.id.endsWith('--padrao'))
	await abrir(page, (c06 as Entrada).id)

	const acao = page.getByRole('button', { name: 'Pausar recebimento', exact: true })
	await expect(acao.locator('.dwhub-botao-flutuante-no-celular.lucide-pause')).toBeVisible()
	await expect(acao.locator('.lucide-plus')).toHaveCount(0)
})

test('a 390 px a navbar abre em gaveta com o menu e o Sair, e a ação é o botão flutuante', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 667 })
	// a B04 tem ação na navbar ("Novo cliente"); a B01 perdeu a dela com a A6
	const [b04] = await storiesDe(page, ['B04'])
	await abrir(page, (b04 as Entrada).id)

	const navbar = page.getByRole('navigation', { name: 'Hub' })
	await expect(navbar.getByRole('link', { name: 'Leads' })).toBeHidden()
	// 06/11: a ação da tela é o botão flutuante, no canto de baixo à direita; no celular, só o ícone (task 124)
	const acao = page.getByRole('button', { name: 'Novo cliente', exact: true })
	await expect(acao).toBeInViewport()
	const caixa = await acao.boundingBox()
	if (!caixa) throw new Error('sem medida')
	expect(caixa.x + caixa.width).toBeGreaterThan(390 - 40)
	expect(caixa.y + caixa.height).toBeGreaterThan(667 - 40)
	expect(caixa.width).toBe(48)
	// o "+" é de quem cria: "Novo cliente" mostra só ele, sem o ícone do desktop
	await expect(acao.locator('.dwhub-botao-flutuante-no-celular.lucide-plus')).toBeVisible()
	await expect(acao.locator('.dwhub-botao-flutuante-icone')).toBeHidden()

	await navbar.getByRole('button', { name: 'Abrir menu' }).click()
	await expect(navbar.getByRole('button', { name: 'Fechar menu' })).toHaveAttribute('aria-expanded', 'true')
	await expect(navbar.getByRole('link', { name: 'Leads' })).toBeInViewport()
	// a gaveta não repete a ação: ela é o botão flutuante
	await expect(acao).toBeHidden()

	// 106.13: o "Sair" está à vista na gaveta, sem abrir o submenu do perfil
	const perfil = navbar.getByRole('button', { name: 'Perfil' })
	const sair = navbar.getByRole('button', { name: 'Sair' })
	await expect(perfil).toHaveAttribute('aria-expanded', 'false')
	await expect(sair).toBeInViewport()
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

	// Task 124: a folha do avatar nunca é vazia (o "Meu perfil" e o "Sair" estão sempre nela), mesmo sem o papel na story
	await perfil.click()
	await expect(perfil).toHaveAttribute('aria-expanded', 'true')
	const folha = navbar.locator('.dwhub-perfil-menu')
	await expect(folha.getByRole('link', { name: 'Meu perfil' })).toBeInViewport()
	await expect(folha.getByRole('button', { name: 'Sair' })).toBeInViewport()
	await folha.getByRole('button', { name: 'Fechar o menu' }).click()
	await expect(folha).toHaveCount(0)
	await expect(perfil).toBeFocused()

	// sem menu do perfil aberto, o Esc fecha a gaveta e devolve o foco ao botão dela
	await page.keyboard.press('Escape')
	await expect(navbar.getByRole('button', { name: 'Abrir menu' })).toBeFocused()
})

/**
 * Task 124: na gaveta, o menu do avatar é uma folha que sobe de baixo, com todos os itens à vista em linhas de 48 px e o
 * "Sair" no fim (o direto da gaveta, do 106.13, segue no rodapé). Fecha pelo Esc, pelo X, pelo toque no fundo e pelo
 * arrasto da alça. A D02 (o menu do Gerente aberto, com os itens dele) é a story que os tem.
 */
test('a 390 px o menu do avatar na gaveta é uma folha de baixo com todos os itens', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 667 })
	await abrir(page, 'hub-gerente-d01-visão-geral--menu-do-perfil')

	const navbar = page.getByRole('navigation', { name: 'Hub' })
	// o toque no botão da gaveta é fora do menu do perfil e o fecha: abre-se de novo, já com os itens
	await navbar.getByRole('button', { name: 'Abrir menu' }).click()
	const perfil = navbar.getByRole('button', { name: 'Perfil' })
	await perfil.click()
	await expect(perfil).toHaveAttribute('aria-expanded', 'true')
	const folha = navbar.locator('.dwhub-perfil-menu')
	await expect(folha).toBeVisible()
	// presa ao pé da tela, na largura toda. Mede depois de assentar: enquanto a gaveta abre, as ações dela entram com
	// um `transform` (`dwhub-gaveta-item`), que vira o bloco de referência da folha fixa; e a folha sobe com a dela.
	const assentada = () =>
		expect
			.poll(async () => {
				const caixa = await folha.boundingBox()
				return caixa && [caixa.x, caixa.width, Math.round(caixa.y + caixa.height)]
			})
			.toEqual([0, 390, 667])
	await assentada()
	for (const nome of ['Meu perfil', 'Auditoria', 'Financeiro', 'Metas e desempenho', 'Pedidos do titular']) {
		const item = folha.getByRole('link', { name: nome })
		await expect(item).toBeInViewport()
		expect((await item.boundingBox())?.height).toBeGreaterThanOrEqual(48)
	}
	await expect(folha.getByRole('button', { name: 'Sair' })).toBeInViewport()
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

	// o primeiro Esc fecha só o menu do perfil; o segundo, a gaveta
	await page.keyboard.press('Escape')
	await expect(perfil).toBeFocused()
	await expect(perfil).toHaveAttribute('aria-expanded', 'false')

	// o toque no fundo, acima da folha, fecha só a folha
	await perfil.click()
	await page.mouse.click(195, 40)
	await expect(folha).toHaveCount(0)
	await expect(navbar.getByRole('button', { name: 'Fechar menu' })).toBeVisible()

	// arrastar a alça para baixo fecha; um arrasto curto devolve a folha ao lugar
	await perfil.click()
	const alca = folha.locator('.dwhub-perfil-alca')
	const arrastar = async (distancia: number) => {
		// a alça medida no começo da subida ainda está abaixo da janela, e o toque ali é fora do menu, que o fecha
		await assentada()
		const a = await alca.boundingBox()
		if (!a) throw new Error('sem alça')
		await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
		await page.mouse.down()
		await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + distancia, { steps: 5 })
		await page.mouse.up()
	}
	await arrastar(30)
	await expect(folha).toBeVisible()
	await arrastar(160)
	await expect(folha).toHaveCount(0)

	await page.keyboard.press('Escape')
	await expect(navbar.getByRole('button', { name: 'Abrir menu' })).toBeVisible()
})

/**
 * 106.13: um toque no "Sair" da gaveta sai, sem passar pelo submenu do perfil. A story não tem sessão: o
 * `sair()` engole a falha do `signOut` e faz o `location.replace('/dwhub/login')` assim mesmo.
 */
test('a 390 px o toque no Sair da gaveta sai direto, sem abrir o submenu', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 667 })
	await page.route('**/dwhub/login**', route =>
		route.fulfill({ status: 200, contentType: 'text/html', body: '<title>login</title>' }),
	)
	const [b04] = await storiesDe(page, ['B04'])
	await abrir(page, (b04 as Entrada).id)

	const navbar = page.getByRole('navigation', { name: 'Hub' })
	await navbar.getByRole('button', { name: 'Abrir menu' }).click()
	await expect(navbar.getByRole('button', { name: 'Perfil' })).toHaveAttribute('aria-expanded', 'false')
	await navbar.getByRole('button', { name: 'Sair' }).click()

	await expect(page).toHaveURL(/\/dwhub\/login/)
})

/**
 * 106.13 · C-A9: o "Sair" da gaveta vale para os quatro papéis, não só o do corretor. Uma story de cada
 * papel: o corretor (B04), o correspondente (C01), o Gerente (D01) e o financeiro (a fila dele).
 */
const PAPEIS_DA_GAVETA = [
	['corretor', 'hub-corretor-b04-meus-clientes--padrao'],
	['correspondente', 'hub-correspondente-c01-visão-geral--padrao'],
	['Gerente', 'hub-gerente-d01-visão-geral--padrao'],
	['financeiro', 'hub-financeiro-fila-do-financeiro--padrao'],
] as const

for (const [papel, idDaStory] of PAPEIS_DA_GAVETA) {
	test(`a 390 px, ${papel}: o Sair está à vista na gaveta e sai num toque`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 667 })
		await page.route('**/dwhub/login**', route =>
			route.fulfill({ status: 200, contentType: 'text/html', body: '<title>login</title>' }),
		)
		await abrir(page, idDaStory)

		const navbar = page.getByRole('navigation', { name: 'Hub' })
		await navbar.getByRole('button', { name: 'Abrir menu' }).click()
		const perfil = navbar.getByRole('button', { name: 'Perfil' })
		const sair = navbar.getByRole('button', { name: 'Sair' })
		await expect(perfil).toHaveAttribute('aria-expanded', 'false')
		await expect(sair).toHaveCount(1)
		await expect(sair).toBeInViewport()

		await sair.click()
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})
}

/** 106.13 · C-A9: o "Sair" entra na ordem do Tab da gaveta, e o Esc devolve o foco ao botão dela. */
test('a 390 px o Sair da gaveta é alcançado pelo Tab e o Esc devolve o foco ao botão', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 667 })
	const [b04] = await storiesDe(page, ['B04'])
	await abrir(page, (b04 as Entrada).id)

	const navbar = page.getByRole('navigation', { name: 'Hub' })
	await navbar.getByRole('button', { name: 'Abrir menu' }).click()
	await navbar.getByRole('button', { name: 'Perfil' }).focus()
	await page.keyboard.press('Tab')
	await expect(navbar.getByRole('button', { name: 'Sair' })).toBeFocused()
	await page.keyboard.press('Escape')
	await expect(navbar.getByRole('button', { name: 'Abrir menu' })).toBeFocused()
})

/**
 * O Esc fecha a gaveta, e o que tinha o foco some com ela: sem devolver o foco ao botão, quem usa
 * teclado ou leitor de tela cai no `body` e o próximo Tab continua do meio da página.
 */
test('a 390 px o Esc na gaveta devolve o foco ao botão do menu', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 667 })
	const [b01] = await storiesDe(page, ['B01'])
	await abrir(page, (b01 as Entrada).id)

	const navbar = page.getByRole('navigation', { name: 'Hub' })
	await navbar.getByRole('button', { name: 'Abrir menu' }).click()
	await navbar.getByRole('link', { name: 'Leads' }).focus()
	await page.keyboard.press('Escape')
	await expect(navbar.getByRole('link', { name: 'Leads' })).toBeHidden()
	await expect(navbar.getByRole('button', { name: 'Abrir menu' })).toBeFocused()
})

test('acima de 900 px a navbar é a do pen, sem o botão da gaveta', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	const [b01] = await storiesDe(page, ['B01'])
	await abrir(page, (b01 as Entrada).id)
	const navbar = page.getByRole('navigation', { name: 'Hub' })
	await expect(navbar.getByRole('button', { name: 'Abrir menu' })).toBeHidden()
	await expect(navbar.getByRole('link', { name: 'Leads' })).toBeVisible()
	await expect(navbar).toHaveCSS('height', '68px')
})

/**
 * Área de toque de 44 px (item 66): os links de ação em texto ("Abrir", "Ver histórico") tinham 22 px
 * de altura, e os botões de zoom e girar do visualizador, 17. Num aparelho de toque a área cresce
 * por um `::before` transparente; o desenho não muda.
 */
test.describe('no toque', () => {
	test.use({ hasTouch: true })

	const ALVOS =
		'a.dwhub-link, button.dwhub-link, a.dwhub-painel-acao, button.dwhub-painel-acao, .dwhub-visualizador-icone, .dwhub-dialogo-fechar'

	for (const codigo of ['B09', 'C03', 'B04', 'B16', 'C01', 'C02']) {
		test(`${codigo}: os links e os ícones de ação têm 44 px de toque`, async ({ page }) => {
			await page.setViewportSize({ width: 390, height: 800 })
			const falhas: string[] = []
			let medidos = 0
			for (const story of await storiesDe(page, [codigo])) {
				await abrir(page, story.id)
				const pequenos = await page.evaluate(seletor => {
					const px = (valor: string) => Number.parseFloat(valor) || 0
					return [...document.querySelectorAll<HTMLElement>(seletor)]
						.filter(el => el.getClientRects().length > 0)
						.map(el => {
							const caixa = el.getBoundingClientRect()
							const antes = getComputedStyle(el, '::before')
							return {
								rotulo: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30),
								largura: Math.max(caixa.width, px(antes.width)),
								altura: Math.max(caixa.height, px(antes.height)),
							}
						})
				}, ALVOS)
				medidos += pequenos.length
				// a área maior não pode empurrar a página para o lado
				const rolagem = await page.evaluate(() => document.documentElement.scrollWidth)
				if (rolagem > 390) falhas.push(`${story.id}: scrollWidth ${rolagem} > 390`)
				for (const alvo of pequenos)
					if (alvo.largura < 44 || alvo.altura < 44)
						falhas.push(
							`${story.id}: "${alvo.rotulo}" ${Math.round(alvo.largura)}×${Math.round(alvo.altura)}`,
						)
			}
			// os links de linha da B09 e os ícones do visualizador da C03 são os que o item cita
			if (codigo === 'B09' || codigo === 'C03') expect(medidos).toBeGreaterThan(0)
			expect(falhas).toEqual([])
		})
	}
})

test.describe('barra do visualizador no celular', () => {
	test.use({ hasTouch: true })

	for (const largura of LARGURAS) {
		for (const [id, pdf] of [
			['hub-correspondente-c03-documento-em-revisão--com-pdf-no-celular', true],
			['hub-correspondente-c03-documento-em-revisão--com-imagem', false],
			['hub-corretor-b09-abrir-documento--com-pdf-no-celular', true],
		] as const) {
			test(`${id} a ${largura} px: nome legível e ações sem sobreposição`, async ({ page }) => {
				await page.setViewportSize({ width: largura, height: 844 })
				await abrir(page, id)
				const barra = page.locator('.dwhub-visualizador-barra')
				await barra.scrollIntoViewIfNeeded()
				const controles = barra.locator('.dwhub-visualizador-icone')
				for (const controle of await controles.all()) {
					if (pdf) await expect(controle).toBeHidden()
					else {
						await expect(controle).toBeEnabled()
						const caixa = await controle.boundingBox()
						expect(caixa?.width).toBeGreaterThanOrEqual(44)
						expect(caixa?.height).toBeGreaterThanOrEqual(44)
					}
				}
				const falhas = await barra.evaluate(el => {
					const falhas: string[] = []
					const limite = el.getBoundingClientRect()
					const nome = el.querySelector('strong') as HTMLElement
					if (nome.clientWidth === 0 || nome.scrollWidth > nome.clientWidth + 1)
						falhas.push('nome do arquivo cortado')
					const alvos = [nome, ...el.querySelectorAll('button')].filter(
						alvo => alvo.getClientRects().length > 0,
					)
					for (const [i, alvo] of alvos.entries()) {
						const a = alvo.getBoundingClientRect()
						if (a.left < limite.left || a.right > limite.right + 1) falhas.push('nome ou ação fora da barra')
						for (const outro of alvos.slice(i + 1)) {
							const b = outro.getBoundingClientRect()
							if (
								Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
								Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
							)
								falhas.push('nome ou ações sobrepostos')
						}
						if (alvo.tagName === 'BUTTON') {
							const atingido = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2)
							if (!alvo.contains(atingido)) falhas.push('ação encoberta no ponto de toque')
						}
					}
					return falhas
				})
				expect(falhas).toEqual([])
				if (id.startsWith('hub-correspondente'))
					await expect(barra.getByRole('button', { name: 'Baixar para enviar ao banco' })).toBeVisible()
			})
		}
	}
})

/**
 * O PDF no celular (item 65): o `iframe` com o leitor do navegador não aparece no Chrome do Android e
 * mostra só a primeira página no iOS. Abaixo de 900 px, o visualizador oferece abrir o arquivo em
 * outra aba, no leitor do próprio aparelho.
 */
test('o PDF abre em outra aba no celular e no iframe no desktop', async ({ page }) => {
	const [pdf] = (await storiesDe(page, ['B09'])).filter(s => s.id.endsWith('--com-pdf'))
	const link = page.getByRole('link', { name: 'Abrir o PDF em outra aba' })
	const leitor = page.locator('iframe.dwhub-visualizador-pdf')

	await page.setViewportSize({ width: 390, height: 667 })
	await abrir(page, (pdf as Entrada).id)
	await expect(link).toBeVisible()
	await expect(link).toHaveAttribute('target', '_blank')
	await expect(link).toHaveAttribute('href', /^data:application\/pdf/)
	await expect(leitor).toBeHidden()

	await page.setViewportSize({ width: 1440, height: 900 })
	await expect(leitor).toBeVisible()
	await expect(link).toBeHidden()
})

/**
 * Task 34: o PDF chega da API com a marca da abertura, e o correspondente também o abre em outra aba no
 * celular, ao lado do "Baixar para enviar ao banco" (que pede a finalidade e registra o download).
 */
test('na C03 a 390 px, o correspondente abre o PDF em outra aba e ainda baixa para o banco', async ({
	page,
}) => {
	const [pdf] = (await storiesDe(page, ['C03'])).filter(s => s.id.endsWith('--com-pdf-no-celular'))
	await page.setViewportSize({ width: 390, height: 844 })
	await abrir(page, (pdf as Entrada).id)
	const link = page.getByRole('link', { name: 'Abrir o PDF em outra aba' })
	await expect(link).toBeVisible()
	await expect(link).toHaveAttribute('target', '_blank')
	await expect(page.getByRole('button', { name: 'Baixar para enviar ao banco' })).toBeVisible()
})

/** Com o diálogo aberto, a tela de trás não rola junto (P2 da frente N2 no anexo B). */
test('a página atrás do diálogo não rola', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 667 })
	const [reagendando] = (await storiesDe(page, ['B05'])).filter(s => s.id.endsWith('--reagendando'))
	await abrir(page, (reagendando as Entrada).id)
	await expect(page.getByRole('dialog')).toBeVisible()
	await page.mouse.move(195, 20)
	await page.mouse.wheel(0, 600)
	await page.waitForTimeout(300)
	expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

/**
 * G01 · A busca global (task 22) abre pela lupa da barra abaixo de 900 px (06/11; antes morava na gaveta): a
 * lista desce no fluxo, sob o campo, e nem ela nem uma linha comprida empurram a página para o lado.
 */
for (const largura of LARGURAS) {
	test(`G01 a ${largura} px: a busca e a lista abrem pela lupa sem vazar`, async ({ page }) => {
		await page.setViewportSize({ width: largura, height: 800 })
		const stories = await storiesDe(page, ['G01'])
		expect(stories.length).toBeGreaterThan(0)
		const falhas: string[] = []
		for (const story of stories) {
			await abrir(page, story.id)
			const navbar = page.getByRole('navigation', { name: 'Hub' })
			await navbar.getByRole('button', { name: 'Buscar' }).click()
			const campo = navbar.getByRole('combobox', { name: 'Buscar por nome ou CPF' })
			await expect(campo).toBeInViewport()
			const caixa = await campo.boundingBox()
			if (!caixa || caixa.x < 0 || caixa.x + caixa.width > largura) falhas.push(`${story.id}: campo cortado`)
			for (const opcao of await navbar.getByRole('option').all()) {
				const b = await opcao.boundingBox()
				if (!b || b.x < 0 || b.x + b.width > largura) falhas.push(`${story.id}: opção cortada`)
			}
			const rolagem = await page.evaluate(() => document.documentElement.scrollWidth)
			if (rolagem > largura) falhas.push(`${story.id}: scrollWidth ${rolagem} > ${largura}`)
		}
		expect(falhas).toEqual([])
	})
}

/**
 * 06/11: a gaveta aberta é uma folha sobre a tela. O que ela cobre fica `inert` (o Tab não sai para trás do fundo),
 * e o toque no fundo a fecha, sem deixar a tela presa.
 */
test('a 390 px a gaveta aberta deixa a tela inerte, e o toque no fundo a fecha', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 667 })
	const [b04] = await storiesDe(page, ['B04'])
	await abrir(page, (b04 as Entrada).id)

	const navbar = page.getByRole('navigation', { name: 'Hub' })
	const corpo = page.locator('.dwhub-tela-corpo')
	await navbar.getByRole('button', { name: 'Abrir menu' }).click()
	await expect(corpo).toHaveJSProperty('inert', true)

	// Codex na #366: a tela atrás da folha não rola com a roda nem com o dedo sobre o fundo
	// a folha desce do alto: o fundo livre fica embaixo dela
	await page.mouse.move(195, 600)
	await page.mouse.wheel(0, 600)
	await page.waitForTimeout(300)
	expect(await page.evaluate(() => window.scrollY)).toBe(0)

	await page.mouse.click(195, 600)
	await expect(navbar.getByRole('button', { name: 'Abrir menu' })).toBeVisible()
	await expect(corpo).toHaveJSProperty('inert', false)
})
