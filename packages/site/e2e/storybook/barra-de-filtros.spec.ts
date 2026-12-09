import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page, test } from '@playwright/test'

/**
 * Prova de clique da barra de filtros (125-A, task A2c; C-2, C-6, C-7; L-374 e L-379).
 *
 * Roda no Storybook estático (`playwright.celular.config.ts`), na story `Hub/Barra de filtros`. Cada controle recebe
 * um clique de mouse de verdade (`locator.click()`, `page.mouse`), nunca `force`, `dispatchEvent` nem `.click()` de
 * dentro de um `evaluate`: antes do clique a caixa do controle é visível e com tamanho, e o elemento no centro dela é
 * ele ou um filho (`elementFromPoint`). "Outro elemento recebe o clique" é achado, com o elemento que estava por cima.
 */

const LARGURAS = [1440, 1024, 901, 768, 390] as const
const ALTURA = (largura: number) => (largura >= 901 ? 900 : 844)
const CORTE_DO_CELULAR = 900
const STORY = 'hub-barra-de-filtros--dois-filtros-e-busca'
const KIT = join(__dirname, '..', '..', '..', '..', 'design', 'fidelity', 'kit-barra-de-filtros')

async function abrir(page: Page, largura: number, altura = ALTURA(largura), story = STORY) {
	await page.setViewportSize({ width: largura, height: altura })
	await page.goto(`/iframe.html?id=${story}&viewMode=story`, { waitUntil: 'networkidle' })
	await expect(page.locator('[data-slot="barra-de-filtros"]')).toBeVisible()
}

const filtrar = (page: Page) => page.locator('[data-slot="filtrar"]')
const chips = (page: Page) => page.locator('[data-slot="tirar-filtro"]')
const folha = (page: Page) => page.getByRole('dialog', { name: 'Filtros' })

/** O elemento no centro da caixa é o próprio controle ou um filho dele (L-374). */
async function noCentro(alvo: Locator) {
	await expect(alvo).toBeVisible()
	const caixa = await alvo.boundingBox()
	expect(caixa, 'o controle tem caixa').not.toBeNull()
	expect(caixa?.width ?? 0).toBeGreaterThan(0)
	expect(caixa?.height ?? 0).toBeGreaterThan(0)
	const quem = await alvo.evaluate(
		(el, ponto) => {
			const topo = document.elementFromPoint(ponto.x, ponto.y)
			return {
				ok: !!topo && (topo === el || el.contains(topo)),
				topo: topo ? `${topo.tagName.toLowerCase()}.${topo.className}` : 'nada',
			}
		},
		{ x: (caixa?.x ?? 0) + (caixa?.width ?? 0) / 2, y: (caixa?.y ?? 0) + (caixa?.height ?? 0) / 2 },
	)
	expect(quem.ok, `quem está por cima do controle: ${quem.topo}`).toBe(true)
}

/** Clique de mouse de verdade: a caixa, o centro conferido e o `click()` do ponteiro. */
async function clicar(alvo: Locator) {
	await noCentro(alvo)
	await alvo.click()
}

/** O elemento com foco é o dado (por `data-slot`). */
const focoEm = (page: Page, seletor: string) =>
	page.evaluate(sel => document.activeElement?.matches(sel) ?? false, seletor)

const semRolagemLateral = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

const inertes = (page: Page) => page.evaluate(() => document.querySelectorAll('[inert]').length)

for (const largura of LARGURAS) {
	const celular = largura <= CORTE_DO_CELULAR
	const nomeDoBotao = (n: number) => (celular ? `Filtros (${n})` : `Filtrar (${n})`)

	test(`a ${largura}px: os chips, o "Limpar tudo" e o botão com o rótulo da largura`, async ({ page }) => {
		await abrir(page, largura)
		expect(await semRolagemLateral(page), 'sem rolagem lateral da página').toBe(true)
		await expect(page.getByRole('button', { name: nomeDoBotao(2), exact: true })).toBeVisible()
		// o elemento existia: dois chips antes de tirar
		await expect(chips(page)).toHaveCount(2)

		// L-379: cada chip na faixa, sem cobrir o vizinho
		const medidas = await page.evaluate(() => {
			const faixa = document.querySelector('.dwhub-barra-de-filtros-chips') as HTMLElement
			const f = faixa.getBoundingClientRect()
			const itens = Array.from(faixa.querySelectorAll('.dwhub-chip-de-filtro')).map(c => {
				const r = c.getBoundingClientRect()
				return { esq: r.left, dir: r.right, larg: r.width }
			})
			return {
				faixa: { esq: f.left, dir: f.right, larg: f.width },
				rola: faixa.scrollWidth > faixa.clientWidth,
				itens,
			}
		})
		const sobreposicao = medidas.itens.slice(1).map((c, i) => (medidas.itens[i]?.dir ?? 0) - c.esq)
		mkdirSync(KIT, { recursive: true })
		writeFileSync(
			join(KIT, `chips-${largura}.json`),
			JSON.stringify({ largura, ...medidas, sobreposicao }, null, 2),
		)
		for (const s of sobreposicao) expect(s, 'o chip cobre o vizinho').toBeLessThanOrEqual(0.5)
		for (const c of medidas.itens) {
			expect(c.esq, 'o chip sai pela esquerda da faixa').toBeGreaterThanOrEqual(medidas.faixa.esq - 0.5)
			// a faixa que rola de lado guarda o que não cabe; sem rolar, tudo cabe
			if (!medidas.rola)
				expect(c.dir, 'o chip sai pela direita da faixa').toBeLessThanOrEqual(medidas.faixa.dir + 0.5)
		}

		// o ✕ do primeiro chip: o chip some, sobra um, o foco vai ao ✕ seguinte
		await clicar(chips(page).first())
		await expect(chips(page)).toHaveCount(1)
		await expect(page.getByRole('button', { name: nomeDoBotao(1), exact: true })).toBeVisible()
		expect(await focoEm(page, '[data-slot="tirar-filtro"]'), 'o foco vai ao ✕ do chip que sobrou').toBe(true)

		// o último: o foco vai ao "Filtrar"
		await clicar(chips(page).first())
		await expect(chips(page)).toHaveCount(0)
		expect(await focoEm(page, '[data-slot="filtrar"]'), 'o foco vai ao botão de filtrar').toBe(true)
	})

	test(`a ${largura}px: "Limpar tudo" zera os chips e o campo da busca`, async ({ page }) => {
		await abrir(page, largura)
		const campo = page.getByPlaceholder('Buscar por nome ou CPF')
		await expect(campo).toHaveValue('ana')
		await expect(chips(page)).toHaveCount(2)
		await clicar(page.locator('[data-slot="limpar-tudo"]'))
		await expect(chips(page)).toHaveCount(0)
		await expect(campo).toHaveValue('')
		await expect(page.locator('[data-slot="limpar-tudo"]')).toHaveCount(0)
		expect(await focoEm(page, '[data-slot="busca"] input'), 'o foco vai ao campo da busca').toBe(true)
	})

	test(`a ${largura}px: o botão abre o ${celular ? 'folha' : 'painel'}, uma opção aplica, "Ver N" fecha e devolve o foco`, async ({
		page,
	}) => {
		await abrir(page, largura)
		const botao = filtrar(page)
		await expect(botao).toHaveAttribute('aria-expanded', 'false')
		await expect(folha(page)).toHaveCount(0)
		// o painel fechado não cobre os chips: o centro de cada ✕ é o ✕
		// (a faixa dos chips rola de lado no celular: o que não cabe é trazido à vista, como o dedo faria)
		for (let i = 0; i < 2; i++) {
			await chips(page).nth(i).scrollIntoViewIfNeeded()
			await noCentro(chips(page).nth(i))
		}

		await clicar(botao)
		await expect(botao).toHaveAttribute('aria-expanded', 'true')
		await expect(folha(page)).toBeVisible()
		expect(await focoEm(page, '#' + (await folha(page).getAttribute('aria-labelledby')))).toBe(true)
		expect(await inertes(page), 'o fundo fica inerte').toBeGreaterThan(0)
		// a escolhida vem marcada
		await expect(folha(page).getByRole('radio', { name: 'Instagram' })).toBeChecked()

		// uma opção: o chip de Origem muda na hora (D-12)
		await clicar(folha(page).locator('label', { hasText: 'Site' }))
		await expect(folha(page).getByRole('radio', { name: 'Site' })).toBeChecked()
		await expect(folha(page).getByRole('radio', { name: 'Instagram' })).not.toBeChecked()

		const ver = folha(page).getByRole('button', { name: /^Ver \d+ leads?$/ })
		await expect(ver).toBeVisible()
		await clicar(ver)
		await expect(folha(page)).toHaveCount(0)
		await expect(botao).toHaveAttribute('aria-expanded', 'false')
		expect(await focoEm(page, '[data-slot="filtrar"]'), 'o foco volta ao botão').toBe(true)
		expect(await inertes(page), 'o fundo sai do inert ao fechar').toBe(0)
		await expect(page.getByRole('button', { name: 'Tirar o filtro Origem: Site' })).toBeVisible()
		expect(await semRolagemLateral(page)).toBe(true)
	})

	test(`a ${largura}px: o ✕, o fundo e o Esc fecham e devolvem o foco ao botão`, async ({ page }) => {
		await abrir(page, largura)
		const botao = filtrar(page)

		// ✕
		await clicar(botao)
		await expect(folha(page)).toBeVisible()
		await clicar(folha(page).getByRole('button', { name: 'Fechar os filtros' }))
		await expect(folha(page)).toHaveCount(0)
		expect(await focoEm(page, '[data-slot="filtrar"]')).toBe(true)

		// o fundo: um ponto fora do cartão, que o fundo (e não outro) recebe
		await clicar(botao)
		await expect(folha(page)).toBeVisible()
		const cartao = (await folha(page).boundingBox()) as NonNullable<
			Awaited<ReturnType<Locator['boundingBox']>>
		>
		const ponto = celular ? { x: largura / 2, y: Math.max(4, cartao.y / 2) } : { x: largura - 8, y: 8 }
		const topo = await page.evaluate(p => document.elementFromPoint(p.x, p.y)?.className ?? 'nada', ponto)
		expect(String(topo), 'o ponto fora do cartão cai no fundo da folha').toContain(
			'dwhub-folha-de-filtros-fundo',
		)
		await page.mouse.click(ponto.x, ponto.y)
		await expect(folha(page)).toHaveCount(0)
		await expect(botao).toHaveAttribute('aria-expanded', 'false')
		expect(await focoEm(page, '[data-slot="filtrar"]')).toBe(true)
		expect(await inertes(page)).toBe(0)

		// Esc
		await clicar(botao)
		await expect(folha(page)).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(folha(page)).toHaveCount(0)
		expect(await focoEm(page, '[data-slot="filtrar"]')).toBe(true)
	})

	test(`a ${largura}px: "Limpar tudo" da folha zera os filtros e leva o foco ao título`, async ({ page }) => {
		await abrir(page, largura)
		await clicar(filtrar(page))
		await expect(folha(page)).toBeVisible()
		await expect(chips(page)).toHaveCount(2)
		await clicar(folha(page).locator('[data-slot="limpar-tudo-da-folha"]'))
		await expect(chips(page)).toHaveCount(0)
		await expect(folha(page).getByRole('radio', { name: 'Todas as origens' })).toBeChecked()
		await expect(page.getByPlaceholder('Buscar por nome ou CPF')).toHaveValue('')
		expect(await focoEm(page, '[role="dialog"] h2'), 'o foco fica no título da folha').toBe(true)
	})
}

test('a folha aberta a 390 vira painel a 1024 sem desmontar', async ({ page }) => {
	await abrir(page, 390, 844)
	await clicar(filtrar(page))
	await expect(folha(page)).toBeVisible()
	// uma escolha e o foco nela: é o que tem de sobreviver
	await clicar(folha(page).locator('label', { hasText: 'Site' }))
	await expect(folha(page).getByRole('radio', { name: 'Site' })).toBeChecked()
	expect(await inertes(page)).toBeGreaterThan(0)

	const antes = await page.evaluate(() => {
		const dialogo = document.querySelector('[role="dialog"]') as HTMLElement
		dialogo.dataset.marca = 'o-mesmo'
		;(document.activeElement as HTMLElement).dataset.marcaFoco = 'o-mesmo'
		return { posicao: getComputedStyle(dialogo).position, larg: dialogo.getBoundingClientRect().width }
	})
	expect(antes.posicao, 'a 390 é a folha de baixo').toBe('fixed')

	await page.setViewportSize({ width: 1024, height: 768 })
	await expect(page.getByRole('button', { name: 'Filtrar (2)', exact: true })).toBeVisible()

	const depois = await page.evaluate(() => {
		const dialogo = document.querySelector('[role="dialog"]') as HTMLElement | null
		return {
			marca: dialogo?.dataset.marca ?? null,
			posicao: dialogo ? getComputedStyle(dialogo).position : null,
			larg: dialogo?.getBoundingClientRect().width ?? 0,
			focoMarcado: (document.activeElement as HTMLElement | null)?.dataset.marcaFoco ?? null,
			dialogos: document.querySelectorAll('[role="dialog"]').length,
		}
	})
	expect(depois.dialogos).toBe(1)
	expect(depois.marca, 'é o mesmo diálogo, não um novo').toBe('o-mesmo')
	expect(depois.posicao, 'a 1024 é o painel ancorado').toBe('absolute')
	expect(antes.larg, 'a folha ocupa a largura da janela').toBe(390)
	expect(depois.larg, 'o painel tem os 440 px do desenho').toBe(440)
	expect(depois.focoMarcado, 'o foco ficou onde estava').toBe('o-mesmo')
	await expect(filtrar(page)).toHaveAttribute('aria-expanded', 'true')
	await expect(folha(page).getByRole('radio', { name: 'Site' })).toBeChecked()
	expect(await inertes(page), 'o fundo segue inerte com o painel aberto').toBeGreaterThan(0)

	// fechar pelo ✕ com o mouse: o inert sai e o foco volta ao botão
	await clicar(folha(page).getByRole('button', { name: 'Fechar os filtros' }))
	await expect(folha(page)).toHaveCount(0)
	expect(await inertes(page), 'o fundo sai do inert ao fechar').toBe(0)
	expect(await focoEm(page, '[data-slot="filtrar"]')).toBe(true)
	// e a escolha ficou
	await expect(page.getByRole('button', { name: 'Tirar o filtro Origem: Site' })).toBeVisible()
})

test('o painel cabe na janela a 1440x900 na posição da A02', async ({ page }) => {
	await abrir(page, 1440, 900)
	// a A02 põe a barra abaixo do cabeçalho e dos indicadores: o botão fica no meio da tela. A story não tem esses
	// blocos; um espaço de layout acima da barra a leva à altura em que o painel começa em 452.
	const gap = await (async () => {
		await clicar(filtrar(page))
		let topo = 0
		// a entrada anima: só vale a medida que parou de mudar
		await expect
			.poll(async () => {
				const y = (await folha(page).boundingBox())?.y ?? 0
				const parou = y === topo
				topo = y
				return parou
			})
			.toBe(true)
		await page.keyboard.press('Escape')
		await expect(folha(page)).toHaveCount(0)
		return topo
	})()
	await page.addStyleTag({ content: `.dwhub-tela { margin-top: ${452 - gap}px; }` })
	await clicar(filtrar(page))
	await expect(folha(page)).toBeVisible()
	// o painel anima a entrada: espera a posição assentar
	await expect
		.poll(async () => Math.round((await folha(page).boundingBox())?.y ?? 0), { timeout: 5000 })
		.toBe(452)
	const caixa = (await folha(page).boundingBox()) as NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>
	expect(caixa.y, 'o painel começa em 452').toBeGreaterThanOrEqual(451.5)
	expect(caixa.y).toBeLessThanOrEqual(452.5)
	expect(caixa.y + caixa.height, 'o painel termina antes do pé da janela (884)').toBeLessThanOrEqual(884.5)
	expect(caixa.y + caixa.height).toBeGreaterThan(800)

	// o "Ver N" do rodapé está dentro da janela e recebe o clique
	const ver = folha(page).getByRole('button', { name: /^Ver \d+ leads?$/ })
	const caixaDoVer = (await ver.boundingBox()) as NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>
	expect(caixaDoVer.y + caixaDoVer.height).toBeLessThanOrEqual(900)
	await clicar(ver)
	await expect(folha(page)).toHaveCount(0)
})

test('tirar o último chip leva o foco ao Filtrar', async ({ page }) => {
	await abrir(page, 1440, 900)
	await expect(chips(page)).toHaveCount(2)
	await clicar(chips(page).first())
	await expect(chips(page)).toHaveCount(1)
	await clicar(chips(page).first())
	await expect(chips(page)).toHaveCount(0)
	expect(await focoEm(page, '[data-slot="filtrar"]'), 'o foco vai ao "Filtrar"').toBe(true)
	expect(await page.evaluate(() => document.activeElement?.tagName), 'o foco não caiu no body').not.toBe(
		'BODY',
	)
})

test('a 390 a faixa dos chips rola de lado dentro dela, sem rolar a página', async ({ page }) => {
	await abrir(page, 390, 844)
	// com chips demais para a faixa: abre a folha e liga todas as dimensões
	await clicar(filtrar(page))
	for (const rotulo of ['Não triado', 'Com corretor', 'Instagram', 'Bloqueado']) {
		await clicar(folha(page).locator('label', { hasText: rotulo }).first())
	}
	await clicar(folha(page).getByRole('button', { name: 'Fechar os filtros' }))
	await expect(chips(page)).toHaveCount(4)
	const faixa = await page.evaluate(() => {
		const f = document.querySelector('.dwhub-barra-de-filtros-chips') as HTMLElement
		const antes = f.getBoundingClientRect()
		f.scrollLeft = f.scrollWidth
		const r = f.getBoundingClientRect()
		return {
			rola: f.scrollWidth > f.clientWidth,
			moveu: f.scrollLeft > 0,
			largAntes: antes.width,
			largDepois: r.width,
			paginaRola: document.documentElement.scrollWidth > document.documentElement.clientWidth,
			ultimoDir: Array.from(f.children).at(-1)?.getBoundingClientRect().right ?? 0,
			faixaDir: r.right,
		}
	})
	expect(faixa.rola, 'a faixa guarda o que não cabe').toBe(true)
	expect(faixa.moveu).toBe(true)
	expect(faixa.paginaRola, 'a página não rola de lado').toBe(false)
	expect(faixa.largDepois).toBe(faixa.largAntes)
	// 1 px de tolerância: com o "Limpar tudo" ao lado a faixa tem largura fracionária, e a rolagem até o fim arredonda
	expect(faixa.ultimoDir).toBeLessThanOrEqual(faixa.faixaDir + 1)
	// o ✕ do último chip, rolado até o fim, recebe o clique
	await clicar(chips(page).last())
	await expect(chips(page)).toHaveCount(3)
})

/**
 * A área de toque de 44 px do ✕ do chip (`pointer: coarse`, o `::before` do item 66) numa faixa que rola de lado. Com
 * `overflow-x: auto` o `overflow-y` computado vira `auto` também: a faixa cortava o `::before` na altura dela (36 px)
 * e rolava 4 px na vertical. Medido no navegador, de dedo: a caixa do ✕ (24 px) e os pontos a 21 px do centro, para
 * cima e para baixo, que têm de ser do ✕ (a 44 px, o `elementFromPoint` devolve o ✕ ou um filho dele).
 */
test.describe('no toque', () => {
	test.use({ hasTouch: true })

	test('o ✕ do chip tem 44 px de toque a 390 sem rolar a faixa', async ({ page }) => {
		await abrir(page, 390, 844)
		expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'o toque liga a regra').toBe(
			true,
		)
		await expect(chips(page)).toHaveCount(2)

		const faixa = await page.evaluate(() => {
			const f = document.querySelector('.dwhub-barra-de-filtros-chips') as HTMLElement
			return { alturaRolavel: f.scrollHeight - f.clientHeight, rolagem: f.scrollTop }
		})
		expect(faixa.alturaRolavel, 'a faixa não rola na vertical').toBeLessThanOrEqual(0)
		expect(faixa.rolagem).toBe(0)

		const alvo = chips(page).first()
		await alvo.scrollIntoViewIfNeeded()
		const caixa = (await alvo.boundingBox()) as NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>
		const centro = { x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 }
		for (const [dx, dy] of [
			[0, -21],
			[0, 21],
			[-21, 0],
			[21, 0],
		] as const) {
			const quem = await alvo.evaluate(
				(el, p) => {
					const topo = document.elementFromPoint(p.x, p.y)
					return {
						ok: !!topo && (topo === el || el.contains(topo)),
						topo: topo ? `${topo.tagName.toLowerCase()}.${topo.className}` : 'nada',
					}
				},
				{ x: centro.x + dx, y: centro.y + dy },
			)
			expect(quem.ok, `a ${dx},${dy} do centro do ✕ (44 px de toque), quem recebe é: ${quem.topo}`).toBe(true)
		}
		expect(await semRolagemLateral(page), 'sem rolagem lateral da página').toBe(true)
	})
})

test('a 390 a sombra da folha termina sem linha na borda de cima', async ({ page }) => {
	await abrir(page, 390, 844)
	await clicar(filtrar(page))
	await expect(folha(page)).toBeVisible()
	await expect
		.poll(async () => Math.round((await folha(page).boundingBox())?.y ?? 0), { timeout: 5000 })
		.toBeGreaterThan(0)
	await page.waitForTimeout(500) // a entrada anima; sem isto o print pega a folha no meio do caminho
	const caixa = (await folha(page).boundingBox()) as NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>
	const y = Math.floor(caixa.y) - 6
	expect(y, 'há fundo acima da folha para medir').toBeGreaterThan(0)
	const png = await page.screenshot({ clip: { x: 0, y, width: 390, height: 1 } })
	mkdirSync(KIT, { recursive: true })
	writeFileSync(join(KIT, 'folha-390-linha-acima.png'), png)
	writeFileSync(join(KIT, 'folha-390-tela.png'), await page.screenshot())
	const luminancias = await page.evaluate(
		async ({ base64 }) => {
			const img = new Image()
			img.src = `data:image/png;base64,${base64}`
			await img.decode()
			const c = document.createElement('canvas')
			c.width = img.width
			c.height = img.height
			const ctx = c.getContext('2d') as CanvasRenderingContext2D
			ctx.drawImage(img, 0, 0)
			const d = ctx.getImageData(0, 0, c.width, 1).data
			return Array.from(
				{ length: c.width },
				(_, i) => 0.2126 * (d[i * 4] ?? 0) + 0.7152 * (d[i * 4 + 1] ?? 0) + 0.0722 * (d[i * 4 + 2] ?? 0),
			)
		},
		{ base64: png.toString('base64') },
	)
	const saltos = luminancias.slice(1).map((v, i) => Math.abs(v - (luminancias[i] ?? 0)))
	const maior = Math.max(...saltos)
	writeFileSync(
		join(KIT, 'folha-390-perfil.json'),
		JSON.stringify({ y, maiorSalto: maior, luminancias, saltos }, null, 2),
	)
	expect(
		maior,
		'a sombra não pode terminar em linha: o maior salto entre colunas vizinhas',
	).toBeLessThanOrEqual(3)
})
