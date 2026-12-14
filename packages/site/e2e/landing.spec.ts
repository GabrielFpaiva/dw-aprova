import { expect, type Page, test } from '@playwright/test'
import { PNG } from 'pngjs'
import { CAPA_DA_ROTA, TAMANHOS_DO_HERO } from '../lib/capas'
import { COMO_FUNCIONA, conversaSobreImovel, IMAGENS_CAPA, IMOVEIS } from '../lib/conteudo'

/**
 * A home longa no ritmo do FIND (spec 2026-10-06) e a troca de página pela barra.
 *
 * Playwright 1.56: o movimento reduzido vai em `contextOptions` (o `reducedMotion` direto no
 * `test.use` é ignorado).
 */

test.describe('home', () => {
	test('cada card abre o WhatsApp já falando daquele imóvel', async ({ page }) => {
		await page.goto('/')
		const grade = page.getByRole('region', { name: /Empreendimentos/ })
		for (const imovel of IMOVEIS) {
			const card = grade.getByRole('link', { name: new RegExp(imovel.nome) })
			await expect(card).toHaveCount(1)
			await expect(card).toHaveAttribute('href', conversaSobreImovel(imovel))
		}
	})

	for (const [aparelho, userAgent, destino] of [
		[
			'Android',
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile',
			'https://play.google.com/store/apps/details?id=br.com.dwimoveisjp.app',
		],
		[
			'iPhone',
			'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
			'https://apps.apple.com/br/app/dw-aprova/id6836589472',
		],
		[
			'computador',
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0',
			'https://dw-aprova-app.vercel.app/?instalar=1',
		],
	] as const) {
		test(`"Baixar o app" no ${aparelho} leva ao lugar certo`, async ({ browser }) => {
			const contexto = await browser.newContext({ userAgent })
			const page = await contexto.newPage()
			await page.goto('/')
			await expect(page.getByRole('link', { name: /Baixar o app e ver todos/ })).toHaveAttribute(
				'href',
				destino,
			)
			await contexto.close()
		})
	}

	for (const [aparelho, userAgent, ordem] of [
		[
			'iPhone',
			'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
			['Baixar na App Store', 'Baixar na Google Play', 'Usar versão web'],
		],
		[
			'Android',
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile',
			['Baixar na Google Play', 'Baixar na App Store', 'Usar versão web'],
		],
	] as const) {
		test(`o app vem logo depois do hero e, no ${aparelho}, abre pela loja dele`, async ({ browser }) => {
			const contexto = await browser.newContext({ userAgent })
			const page = await contexto.newPage()
			await page.goto('/')
			const app = page.getByRole('region', { name: 'Sua compra inteira no seu celular' })
			await expect(page.locator('.lp-hero + section#baixar')).toHaveCount(1)
			await expect(app.getByRole('heading', { level: 2 })).toBeVisible()
			await expect(app.getByRole('link')).toHaveText([...ordem])
			await contexto.close()
		})
	}

	// o botão principal do hero e o da barra: a loja do aparelho num toque; no computador, a seção do app
	for (const [aparelho, userAgent, destino] of [
		[
			'Android',
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile',
			'https://play.google.com/store/apps/details?id=br.com.dwimoveisjp.app',
		],
		[
			'iPhone',
			'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
			'https://apps.apple.com/br/app/dw-aprova/id6836589472',
		],
		['computador', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0', '#baixar'],
	] as const) {
		test(`"Baixar o app" do hero e da barra, no ${aparelho}, leva a ${destino}`, async ({ browser }) => {
			const contexto = await browser.newContext({ userAgent })
			const page = await contexto.newPage()
			await page.goto('/')
			await expect(
				page.locator('.lp-hero').getByRole('link', { name: 'Baixar o app grátis' }),
			).toHaveAttribute('href', destino)
			await expect(page.locator('.barra').getByRole('link', { name: 'Baixar o app' })).toHaveAttribute(
				'href',
				destino,
			)
			await contexto.close()
		})
	}

	test('no computador, "Baixar o app" desce até as lojas, com o título fora da barra', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 })
		await page.goto('/?motion=0')
		await page.locator('.lp-hero').getByRole('link', { name: 'Baixar o app grátis' }).click()
		await expect(page).toHaveURL(/#baixar$/)
		await expect(page.getByRole('link', { name: 'Baixar na Google Play' })).toBeInViewport()
		const fimDaBarra = await page.locator('.lp-barra').evaluate(el => el.getBoundingClientRect().bottom)
		const topo = await page.locator('#acesso-titulo').evaluate(el => el.getBoundingClientRect().top)
		expect(topo).toBeGreaterThanOrEqual(fimDaBarra)
	})

	test('a home não tem botão flutuante do WhatsApp', async ({ page }) => {
		await page.goto('/')
		await expect(page.locator('.zap')).toHaveCount(0)
	})

	for (const [nome, destino] of [
		['Ver como funciona', '/como-funciona'],
		['Conheça os corretores', '/colaboradores'],
		['Ver todas as dúvidas', '/duvidas'],
	] as const) {
		test(`"${nome}" leva a ${destino}`, async ({ page }) => {
			// sem movimento: o link sobe 56 px ao entrar na tela, e na máquina lenta do CI ele saía de baixo do
			// ponteiro entre apertar e soltar (#408)
			await page.goto('/?motion=0')
			await page.getByRole('link', { name: new RegExp(nome) }).click()
			await expect(page).toHaveURL(destino)
		})
	}

	test('o título do hero está em dois tons', async ({ page }) => {
		await page.goto('/')
		const h1 = page.getByRole('heading', { level: 1 })
		await expect(h1).toHaveText(/Sua casa\s*começa aqui/)
		const cores = await h1.locator('span').evaluateAll(els => els.map(e => getComputedStyle(e).color))
		expect(new Set(cores).size).toBe(2)
	})

	// a barra fica fixa por cima do céu: o título tem que começar abaixo dela
	for (const viewport of [
		{ width: 1440, height: 900 },
		{ width: 390, height: 844 },
	]) {
		test(`em ${viewport.width}px o título do hero começa abaixo da barra`, async ({ page }) => {
			await page.setViewportSize(viewport)
			await page.goto('/?motion=0')
			const fimDaBarra = await page.locator('.lp-barra').evaluate(el => el.getBoundingClientRect().bottom)
			const topoDoTitulo = await page
				.getByRole('heading', { level: 1 })
				.evaluate(el => el.getBoundingClientRect().top)
			expect(topoDoTitulo).toBeGreaterThan(fimDaBarra + 16)
		})
	}

	// a foto do hero é real e clara: o véu segura o branco do título (4,5:1), o segundo tom a 75%
	// (texto grande, 3:1) e o subtítulo (4,5:1), no pixel mais claro atrás de cada linha
	for (const viewport of [
		{ width: 1440, height: 900 },
		{ width: 390, height: 844 },
		{ width: 1280, height: 720 },
		// a área útil de um notebook 1366×768, e o tablet deitado: o título na largura toda chega ao lado claro da foto
		{ width: 1366, height: 657 },
		{ width: 820, height: 600 },
		{ width: 360, height: 740 },
	]) {
		test(`em ${viewport.width}×${viewport.height} o texto do hero tem contraste sobre o véu`, async ({
			page,
		}) => {
			await page.setViewportSize(viewport)
			await page.goto('/?motion=0')
			await expect(page.locator('.lp-hero[data-movimento="nao"]')).toHaveCount(1)
			await contrasteSobreFoto(page, '.lp-hero', [
				{ seletor: '#hero-titulo .lp-forte', minimo: 4.5 },
				{ seletor: '#hero-titulo .lp-suave', minimo: 3 },
				{ seletor: '.lp-hero-sub', minimo: 4.5 },
			])
		})
	}

	// a foto do hero saiu da régua em 07/10 (`Home.stories.tsx`): o visual dela se prova aqui
	test('a foto do hero vem do otimizador, carregada, com a barra transparente por cima', async ({ page }) => {
		await page.goto('/?motion=0')
		const foto = page.locator('.lp-hero-foto img')
		await expect
			.poll(() => foto.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
			.toBe(true)
		expect(await foto.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain(
			peloOtimizador(CAPA_DA_ROTA['/']),
		)
		expect(await foto.getAttribute('fetchpriority')).toBe('high')
		expect(await foto.getAttribute('sizes')).toBe(TAMANHOS_DO_HERO)
		const barra = page.locator('.barra')
		await expect(barra).not.toHaveAttribute('data-rolada')
		expect(await barra.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
		// a foto cobre o hero inteiro, sem faixa vazia por baixo da barra
		const [caixaFoto, caixaHero] = await Promise.all([
			foto.evaluate(el => el.getBoundingClientRect().toJSON()),
			page.locator('.lp-hero').evaluate(el => el.getBoundingClientRect().toJSON()),
		])
		expect(caixaFoto.top).toBeLessThanOrEqual(caixaHero.top)
		expect(caixaFoto.width).toBeGreaterThanOrEqual(caixaHero.width)
		expect(caixaFoto.height).toBeGreaterThanOrEqual(caixaHero.height)
	})

	test('o hero mostra o título, o subtítulo e os dois botões, e a barra é a branca', async ({ page }) => {
		await page.goto('/')
		await expect(page.getByRole('heading', { level: 1, name: 'Sua casa começa aqui' })).toBeVisible()
		await expect(page.locator('.lp-hero-sub')).toBeVisible()
		const hero = page.locator('.lp-hero')
		await expect(hero.getByRole('link', { name: 'Baixar o app grátis' })).toBeInViewport()
		await expect(hero.getByRole('link', { name: 'Falar com um corretor' })).toBeInViewport()
		await expect(hero.locator('img')).toHaveCount(1)
		await expect(page.locator('.barra')).toHaveAttribute('data-tom', 'escuro')
		// só um logo à vista, no topo e depois de rolar (o `display: block` da barra mostrava os dois)
		const logos = () =>
			page
				.locator('.barra .marca-dw img')
				.evaluateAll(els => els.filter(e => getComputedStyle(e).display !== 'none').length)
		expect(await logos()).toBe(1)
		await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 2, behavior: 'instant' }))
		await expect(page.locator('.barra')).toHaveAttribute('data-rolada', '')
		expect(await logos()).toBe(1)
	})

	for (const width of [390, 820, 1024, 1440]) {
		test(`em ${width}px o hero não cria rolagem horizontal, parado ou rolando`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 })
			await page.goto('/?motion=1')
			for (const y of [0, 450, 900, 1350]) {
				await page.evaluate(t => window.scrollTo({ top: t, behavior: 'instant' }), y)
				await page.waitForTimeout(100)
				const folga = await page.evaluate(
					() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
				)
				expect(folga, `rolagem ${y}`).toBe(0)
			}
		})
	}

	// celular estreito, ou letra aumentada pelo sistema: nada vaza, e o "Baixar o app" da barra fixa fica inteiro
	for (const rota of ['/', '/seu-apartamento']) {
		test(`${rota} em 320px: nada vaza para o lado`, async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 640 })
			await page.goto(`${rota}?motion=0`)
			const medida = await page.evaluate(() => ({
				folga: document.documentElement.scrollWidth - document.documentElement.clientWidth,
				botao: document.querySelector('.barra-app, .campanha-topo-app')?.getBoundingClientRect().right,
			}))
			expect(medida.folga).toBe(0)
			expect(medida.botao).toBeDefined()
			expect(medida.botao).toBeLessThanOrEqual(320)
		})
	}

	test.describe('em 360px', () => {
		test.use({ viewport: { width: 360, height: 740 } })
		test('nada vaza para o lado', async ({ page }) => {
			await page.goto('/')
			const vazamento = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			)
			expect(vazamento).toBe(0)
		})
	})

	test.describe('com movimento reduzido', () => {
		test.use({ contextOptions: { reducedMotion: 'reduce' } })
		test('o hero é o estado final, parado, e as seções já estão no lugar', async ({ page }) => {
			await page.goto('/')
			await expect(page.locator('.lp-hero[data-movimento="nao"]')).toHaveCount(1)
			await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 0.6, behavior: 'instant' }))
			await page.waitForTimeout(300)
			const medida = await page.evaluate(() => ({
				jsMotion: document.documentElement.classList.contains('js-motion'),
				alturaHero: (document.querySelector('.lp-hero') as HTMLElement).offsetHeight,
				tela: window.innerHeight,
				animacoes: document.querySelector('.lp-casa')?.getAnimations({ subtree: true }).length,
				deslocados: [...document.querySelectorAll('.lp-hero *, [data-mv], [data-mv] *')].filter(el => {
					const cs = getComputedStyle(el)
					return (
						(cs.transform !== 'none' && cs.transform !== 'matrix(1, 0, 0, 1, 0, 0)') ||
						cs.translate !== 'none' ||
						cs.scale !== 'none' ||
						(cs.clipPath !== 'none' && !el.classList.contains('so-leitor')) ||
						Number(cs.opacity) < 1
					)
				}).length,
				textura: getComputedStyle(document.querySelector('.lp-hero .mv-textura') as HTMLElement).display,
			}))
			expect(medida.jsMotion).toBe(false)
			expect(medida.alturaHero).toBe(medida.tela)
			expect(medida.animacoes).toBe(0)
			expect(medida.deslocados).toBe(0)
			expect(medida.textura).toBe('none')
		})

		for (const rota of ['/como-funciona', '/colaboradores', '/duvidas']) {
			test(`${rota}: a capa e as seções já estão no lugar, sem textura`, async ({ page }) => {
				await page.goto(rota)
				const medida = await page.evaluate(() => ({
					// só as de CSS: a trilha de /colaboradores tem transições próprias, que o movimento reduzido mantém curtas
					animacoes: document
						.querySelector('main')
						?.getAnimations({ subtree: true })
						.filter(an => an instanceof CSSAnimation).length,
					escondidos: [...document.querySelectorAll('[data-mv], [data-mv] *')].filter(el => {
						const cs = getComputedStyle(el)
						return cs.translate !== 'none' || cs.scale !== 'none' || Number(cs.opacity) < 1
					}).length,
					textura: getComputedStyle(document.querySelector('.lp-capa .mv-textura') as HTMLElement).display,
				}))
				expect(medida.animacoes).toBe(0)
				expect(medida.escondidos).toBe(0)
				expect(medida.textura).toBe('none')
			})
		}
	})

	// quem revisa com `?motion=0` vê a página parada, como com o movimento reduzido do sistema
	test('com ?motion=0 as seções já estão no lugar', async ({ page }) => {
		await page.goto('/?motion=0')
		await expect(page.locator('.lp-hero[data-movimento="nao"]')).toHaveCount(1)
		const medida = await page.evaluate(() => ({
			jsMotion: document.documentElement.classList.contains('js-motion'),
			kit: document.querySelectorAll('[data-mv]').length,
			escondidos: [...document.querySelectorAll('[data-mv], [data-mv] *')].filter(el => {
				const cs = getComputedStyle(el)
				return cs.translate !== 'none' || cs.scale !== 'none' || Number(cs.opacity) < 1
			}).length,
		}))
		expect(medida.jsMotion).toBe(false)
		expect(medida.kit).toBeGreaterThan(10)
		expect(medida.escondidos).toBe(0)
	})

	// o navy da abertura tem a grade que se desenha do centro; ela some quando a foto cobre a tela
	for (const rota of ['/', '/duvidas']) {
		test(`${rota}: a textura da abertura existe na carga e some depois dela`, async ({ page }) => {
			// a primeira visita compila a rota no `next dev`; a medida é da segunda, já hidratada a tempo
			await page.goto(`${rota}?motion=1`)
			await page.waitForLoadState('networkidle')
			await page.goto(`${rota}?motion=1`)
			const textura = page.locator('.mv-textura').first()
			await expect(textura).toHaveCount(1)
			expect(await textura.getAttribute('aria-hidden')).toBe('true')
			expect(await textura.evaluate(el => getComputedStyle(el).animationName)).toBe('mv-textura')
			// some no fim da abertura (ou, se a página desistiu do movimento, nem aparece)
			await expect
				.poll(
					() =>
						textura.evaluate(el => {
							const cs = getComputedStyle(el)
							return cs.display === 'none' || Number(cs.opacity) === 0
						}),
					{ timeout: 6000 },
				)
				.toBe(true)
		})
	}

	test('o kit entra uma vez só: subir de volta não esconde o que já entrou', async ({ page }) => {
		await page.goto('/?motion=1')
		const titulo = page.locator('#duvidas-home-titulo')
		await titulo.scrollIntoViewIfNeeded()
		await expect(titulo).toHaveAttribute('data-revelado', '')
		await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
		await page.waitForTimeout(300)
		await expect(titulo).toHaveAttribute('data-revelado', '')
		await expect(page.locator('[data-mv="escalona"][data-revelado]').first()).toBeAttached()
	})

	test('com movimento, a foto abre na carga e vira cartão ao rolar, sem prender a tela', async ({ page }) => {
		await page.goto('/?motion=1')
		await expect(page.locator('html')).toHaveClass(/js-motion/)
		const tela = await page.evaluate(() => window.innerHeight)
		expect(await page.evaluate(() => (document.querySelector('.lp-hero') as HTMLElement).offsetHeight)).toBe(
			tela,
		)
		// a abertura termina com a foto na tela inteira e o título no lugar
		await expect
			.poll(
				() =>
					page
						.locator('.lp-hero')
						// só as de CSS: as presas à rolagem (o motion acelera a opacidade assim) não acabam
						.evaluate(
							el =>
								el
									.getAnimations({ subtree: true })
									.filter(a => a instanceof CSSAnimation && a.playState === 'running').length,
						),
				{
					timeout: 6000,
				},
			)
			.toBe(0)
		await page.evaluate(t => window.scrollTo({ top: t * 0.6, behavior: 'instant' }), tela)
		await expect
			.poll(() => page.locator('.lp-hero-moldura').evaluate(el => getComputedStyle(el).clipPath))
			.toMatch(/inset\(.*round (1\d|2\d)(\.\d+)?px\)/)
		// as seções de baixo entram ao chegar na tela
		await page.locator('.lp-grade').scrollIntoViewIfNeeded()
		await expect(page.locator('.lp-grade')).toHaveAttribute('data-revelado', '')
		await page.locator('.vitrine-app').scrollIntoViewIfNeeded()
		await expect(page.locator('.vitrine-app')).toHaveAttribute('data-revelado', '')
	})

	test('dá para chegar a cada "ver mais" pelo teclado', async ({ page }) => {
		await page.goto('/')
		const alvos = page.locator('a.lp-mais')
		const total = await alvos.count()
		const vistos = new Set<string>()
		for (let i = 0; i < 80 && vistos.size < total; i++) {
			await page.keyboard.press('Tab')
			const texto = await page.evaluate(() =>
				document.activeElement?.classList.contains('lp-mais') ? document.activeElement.textContent : null,
			)
			if (texto) vistos.add(texto)
		}
		expect(vistos.size).toBe(total)
	})
})

type Medida = {
	quadroDoMovimento: number
	quadroDaUrl: number
	animacao: string
	maiorVaoAteMover: number
}

/**
 * Clica num item da barra e acompanha os quadros até a rota nova se mover: em que quadro a URL
 * mudou, em que quadro a animação de entrada estava rodando, e o maior intervalo entre dois
 * quadros até lá (a tela congelada da tentativa com view transitions ficava sem quadro nenhum
 * por mais de meio segundo).
 */
async function clicarEMedir(page: Page, item: string): Promise<Medida> {
	await page.evaluate(() => {
		const w = window as unknown as { __medida: unknown }
		w.__medida = undefined
		const origem = location.pathname
		// a rota que sai pode ser remontada pelo router no meio da troca: vale só a moldura nova e visível
		const velhas = new Set(document.querySelectorAll('.troca-rota'))
		addEventListener(
			'click',
			() => {
				const clique = performance.now()
				const quadros: number[] = []
				let quadroDaUrl = -1
				const passo = (t: number) => {
					quadros.push(t)
					if (quadroDaUrl < 0 && location.pathname !== origem) quadroDaUrl = quadros.length - 1
					const nova = [...document.querySelectorAll<HTMLElement>('.troca-rota')].find(
						el => !velhas.has(el) && el.checkVisibility(),
					)
					const rodando =
						nova && location.pathname !== origem
							? nova
									.getAnimations({ subtree: true })
									.map(a => (a as CSSAnimation).animationName)
									.find(nome => nome?.startsWith('rota-'))
							: undefined
					if (rodando) {
						const vaos = quadros.map((q, i) => q - (i ? quadros[i - 1] : clique))
						w.__medida = {
							quadroDoMovimento: quadros.length - 1,
							quadroDaUrl,
							animacao: rodando,
							maiorVaoAteMover: Math.max(...vaos),
						}
						return
					}
					if (t - clique < 15_000) requestAnimationFrame(passo)
				}
				requestAnimationFrame(passo)
			},
			{ capture: true, once: true },
		)
	})
	await page
		.getByRole('navigation', { name: 'Seções' })
		.getByRole('link', { name: item, exact: true })
		.click()
	const medida = await page.waitForFunction(() => (window as unknown as { __medida?: Medida }).__medida)
	return (await medida.jsonValue()) as Medida
}

test.describe('troca de página pela barra', () => {
	// o `next dev` compila cada rota na primeira visita; a medida é da troca, não da compilação
	test.beforeEach(async ({ page }) => {
		for (const rota of ['/como-funciona', '/colaboradores', '/duvidas', '/']) await page.goto(rota)
		await page.waitForLoadState('networkidle')
	})

	test('a rota nova entra pelo lado do item clicado, no quadro em que aparece, sem congelar', async ({
		page,
	}) => {
		const ida = await clicarEMedir(page, 'Dúvidas')
		expect(ida.animacao).toBe('rota-entra-pela-direita')
		expect(ida.quadroDoMovimento).toBe(ida.quadroDaUrl)
		expect(ida.maiorVaoAteMover).toBeLessThan(250)
		await expect(page).toHaveURL(/\/duvidas$/)

		const volta = await clicarEMedir(page, 'Como funciona')
		expect(volta.animacao, JSON.stringify(volta)).toBe('rota-entra-pela-esquerda')
		expect(volta.quadroDoMovimento).toBe(volta.quadroDaUrl)
		expect(volta.maiorVaoAteMover).toBeLessThan(250)
	})

	test('com a rota demorando, um fio de carregamento aparece no topo e some quando ela chega', async ({
		page,
	}) => {
		await page.route(/\/duvidas\?_rsc=/, async rota => {
			await new Promise(r => setTimeout(r, 1500))
			await rota.continue()
		})
		const fio = page.locator('.carga-rota[data-carregando]')
		await page
			.getByRole('navigation', { name: 'Seções' })
			.getByRole('link', { name: 'Dúvidas', exact: true })
			.click()
		await expect(fio).toBeVisible()
		await expect.poll(() => fio.evaluate(el => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.9)
		await expect(page).toHaveURL(/\/duvidas$/)
		await expect(page.locator('.carga-rota[data-carregando]')).toHaveCount(0)
	})

	test('a página que sai desliza para o lado oposto enquanto a nova entra, e depois some', async ({
		page,
	}) => {
		const saida = (await page.evaluate(() => {
			return new Promise<string[]>(resolve => {
				addEventListener(
					'click',
					() => {
						const inicio = performance.now()
						const passo = () => {
							const copia = document.querySelector<HTMLElement>('.rota-saindo .rota-copia')
							const nomes = copia ? copia.getAnimations().map(a => (a as CSSAnimation).animationName) : []
							if (nomes.length || performance.now() - inicio > 10_000) resolve(nomes)
							else requestAnimationFrame(passo)
						}
						requestAnimationFrame(passo)
					},
					{ capture: true, once: true },
				)
				document.querySelector<HTMLAnchorElement>('nav[aria-label="Seções"] a[href="/duvidas"]')?.click()
			})
		})) as string[]
		expect(saida).toContain('rota-sai-pela-esquerda')
		await expect(page).toHaveURL(/\/duvidas$/)
		await expect(page.locator('.rota-saindo')).toHaveCount(0)
		await expect(page.locator('.troca-rota')).toHaveCount(1)
	})

	// a cópia é um `cloneNode`: sem cuidado, as animações dela recomeçam (a seção que já tinha
	// surgido some e volta) e ela abre no topo da página, e não no ponto em que a pessoa estava
	test('a cópia da página que sai fica como estava: no mesmo ponto da rolagem e com a seção à vista', async ({
		page,
	}) => {
		await page.evaluate(() =>
			document.getElementById('empreendimentos-titulo')?.scrollIntoView({ block: 'center' }),
		)
		await page.waitForTimeout(500)
		const copia = (await page.evaluate(() => {
			return new Promise<{ antes: number; depois: number; opacidade: number }>(resolve => {
				const titulo = document.querySelector('.troca-rota #empreendimentos-titulo') as HTMLElement
				let antes = 0
				addEventListener(
					'click',
					() => {
						antes = titulo.getBoundingClientRect().top
						const passo = () => {
							const noClone = document.querySelector<HTMLElement>('.rota-saindo #empreendimentos-titulo')
							if (noClone)
								resolve({
									antes,
									depois: noClone.getBoundingClientRect().top,
									opacidade: Number(getComputedStyle(noClone.closest('section') as HTMLElement).opacity),
								})
							else requestAnimationFrame(passo)
						}
						passo()
					},
					{ capture: true, once: true },
				)
				document.querySelector<HTMLAnchorElement>('nav[aria-label="Seções"] a[href="/duvidas"]')?.click()
			})
		})) as { antes: number; depois: number; opacidade: number }
		expect(copia.antes).toBeGreaterThan(0)
		expect(Math.abs(copia.depois - copia.antes)).toBeLessThanOrEqual(1)
		expect(copia.opacidade).toBe(1)
	})

	test('voltar do navegador só esmaece', async ({ page }) => {
		await clicarEMedir(page, 'Colaboradores')
		await page.goBack()
		await expect(page).toHaveURL(/\/$/)
		await expect(page.locator('.troca-rota')).toHaveAttribute('data-entrada', 'esmaece')
	})

	test.describe('com movimento reduzido', () => {
		test.use({ contextOptions: { reducedMotion: 'reduce' } })

		test('a rota nova só esmaece, sem deslocamento', async ({ page }) => {
			await page.evaluate(() => {
				const w = window as unknown as { __copia: boolean }
				w.__copia = false
				new MutationObserver(() => {
					if (document.querySelector('.rota-saindo')) w.__copia = true
				}).observe(document.body, { childList: true })
			})
			const ida = await clicarEMedir(page, 'Dúvidas')
			expect(ida.animacao).toBe('rota-esmaece')
			expect(await page.evaluate(() => (window as unknown as { __copia: boolean }).__copia)).toBe(false)
		})
	})
})

/** Os `scrollY` de cada quadro por `ms`, a partir de agora. */
async function rolagemPorQuadro(page: Page, ms: number): Promise<number[]> {
	return page.evaluate(
		duracao =>
			new Promise<number[]>(resolve => {
				const ys: number[] = []
				const t0 = performance.now()
				const passo = (t: number) => {
					ys.push(Math.round(window.scrollY))
					if (t - t0 < duracao) requestAnimationFrame(passo)
					else resolve(ys)
				}
				requestAnimationFrame(passo)
			}),
		ms,
	)
}

/** O começo da URL que o otimizador do Next serve para a foto (qualquer largura). */
const peloOtimizador = (foto: string) => `/_next/image?url=${encodeURIComponent(foto)}`

/**
 * A barra aquece o mesmo `srcSet`/`sizes` da capa (`lib/capas.ts`): na troca pela barra, a capa da
 * rota nova sai do cache da página, sem pedido novo ao otimizador. Nas duas telas, porque o
 * candidato muda com a largura e a densidade (≈1200 w no celular DPR 3, 1920 w no desktop):
 * aquecer outro candidato que o da capa faria o clique pedir a foto de novo.
 */
for (const tela of [
	{ width: 390, height: 844, dpr: 3 },
	{ width: 1440, height: 900, dpr: 1 },
]) {
	test.describe(`a capa aquecida em ${tela.width}px DPR ${tela.dpr}`, () => {
		test.use({ viewport: { width: tela.width, height: tela.height }, deviceScaleFactor: tela.dpr })

		test('a foto de capa das outras rotas já está baixada antes do clique, e o clique não a pede de novo', async ({
			page,
		}) => {
			await page.goto('/colaboradores')
			await page.waitForLoadState('load')
			const outras = Object.entries(CAPA_DA_ROTA).flatMap(([href, foto]) =>
				href === '/colaboradores' ? [] : [peloOtimizador(foto)],
			)
			await expect
				.poll(() =>
					page.evaluate(
						prefixos =>
							prefixos.filter(prefixo =>
								performance
									.getEntriesByType('resource')
									.some(
										e =>
											new URL(e.name).pathname + new URL(e.name).search.split('&')[0] === prefixo &&
											(e as PerformanceResourceTiming).responseEnd > 0,
									),
							),
						outras,
					),
				)
				.toEqual(outras)

			const capaDuvidas = peloOtimizador(CAPA_DA_ROTA['/duvidas'])
			const pedidos: string[] = []
			page.on('request', pedido => {
				if (pedido.url().includes(capaDuvidas)) pedidos.push(pedido.url())
			})
			// no celular os links da barra ficam escondidos (`.barra nav` só aparece a partir de 820px):
			// o clique vai direto ao `Link`, que faz a mesma navegação pelo cliente
			await page
				.getByRole('navigation', { name: 'Seções', includeHidden: true })
				.getByRole('link', { name: 'Dúvidas', exact: true, includeHidden: true })
				.dispatchEvent('click')
			await expect(page).toHaveURL(/\/duvidas$/)
			const capa = page.locator('main:has(#duvidas-titulo) .lp-capa .story-hero-media img')
			await expect
				.poll(() => capa.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
				.toBe(true)
			expect(await capa.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain(capaDuvidas)
			expect(pedidos).toEqual([])
		})
	})
}

/** Otimizador fora do ar ou cota da Vercel estourada: a foto troca para a crua, uma vez (F-6). */
test.describe('com o otimizador de imagens fora do ar', () => {
	for (const [rota, seletor, crua] of [
		['/?motion=0', '.lp-hero-foto img', CAPA_DA_ROTA['/']],
		['/colaboradores', '.lp-capa .story-hero-media img', CAPA_DA_ROTA['/colaboradores']],
	] as const) {
		test(`${rota}: a capa pede a foto crua e carrega`, async ({ page }) => {
			await page.route('**/_next/image**', pedido => pedido.fulfill({ status: 500, body: '' }))
			await page.goto(rota)
			const foto = page.locator(seletor)
			await expect
				.poll(() =>
					foto.evaluate((img: HTMLImageElement) => ({
						completa: img.complete && img.naturalWidth > 0,
						crua: new URL(img.currentSrc || img.src).pathname,
					})),
				)
				.toEqual({ completa: true, crua })
		})
	}

	// o card da vitrine fixa (fotos locais, sem a API): `FotoDoCard` troca para a crua do mesmo jeito
	test('um card de imóvel pede a foto crua e carrega', async ({ page }) => {
		await page.route('**/_next/image**', pedido => pedido.fulfill({ status: 500, body: '' }))
		await page.goto('/?motion=0')
		const [imovel] = IMOVEIS
		const foto = page
			.getByRole('region', { name: /Empreendimentos/ })
			.getByRole('link', { name: new RegExp(imovel.nome) })
			.locator('.imovel-foto img')
		await foto.scrollIntoViewIfNeeded()
		await expect
			.poll(() =>
				foto.evaluate((img: HTMLImageElement) => ({
					completa: img.complete && img.naturalWidth > 0,
					crua: new URL(img.currentSrc || img.src).pathname,
				})),
			)
			.toEqual({ completa: true, crua: imovel.foto })
	})
})

/** Os passos do /como-funciona e o /contato também saem pelo otimizador (F-1, F-7). */
test.describe('as outras fotos otimizadas', () => {
	const carregada = (img: HTMLImageElement) => ({
		completa: img.complete && img.naturalWidth > 0,
		atual: img.currentSrc,
	})

	test('o passo do /como-funciona vem do otimizador, e o seguinte baixa na troca de passo', async ({
		page,
	}) => {
		await page.goto('/como-funciona?motion=0')
		const foto = page.locator('.lp-passo-foto img')
		await foto.scrollIntoViewIfNeeded()
		await expect
			.poll(async () => {
				const { completa, atual } = await foto.evaluate(carregada)
				return completa && atual.includes(peloOtimizador(COMO_FUNCIONA.midia.passos[0]))
			})
			.toBe(true)
		const pedidos: string[] = []
		page.on('request', pedido => {
			if (pedido.url().includes(peloOtimizador(COMO_FUNCIONA.midia.passos[1]))) pedidos.push(pedido.url())
		})
		await page.getByRole('tab').nth(1).click()
		await expect
			.poll(async () => {
				const { completa, atual } = await foto.evaluate(carregada)
				return completa && atual.includes(peloOtimizador(COMO_FUNCIONA.midia.passos[1]))
			})
			.toBe(true)
		expect(pedidos).toHaveLength(1)
	})

	test('a capa do /contato vem do otimizador, com o filtro e o ken burns no div', async ({ page }) => {
		await page.goto('/contato')
		const midia = page.locator('.captura-hero .story-hero-media')
		const foto = midia.locator('img')
		await expect
			.poll(async () => {
				const { completa, atual } = await foto.evaluate(carregada)
				return completa && atual.includes(peloOtimizador(IMAGENS_CAPA[1]))
			})
			.toBe(true)
		const estilo = await midia.evaluate(el => {
			const s = getComputedStyle(el)
			return { filtro: s.filter, animacao: s.animationName }
		})
		expect(estilo.filtro).not.toBe('none')
		expect(estilo.animacao).toBe('story-ken-burns')
		expect(await foto.evaluate(img => getComputedStyle(img).objectFit)).toBe('cover')
	})
})

test.describe('as fotos e a rolagem das rotas internas', () => {
	test('trocar de rota pela barra ainda volta ao topo na hora, sem rolar', async ({ page }) => {
		await page.goto('/duvidas')
		await page.goto('/colaboradores')
		await page.waitForLoadState('networkidle')
		await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }))
		await page
			.getByRole('navigation', { name: 'Seções' })
			.getByRole('link', { name: 'Dúvidas', exact: true })
			.click()
		await expect(page).toHaveURL(/\/duvidas$/)
		const ys = await rolagemPorQuadro(page, 300)
		expect(ys.every(y => y === 0)).toBe(true)
	})
})

/**
 * A barra fica sem fundo enquanto a imagem do topo está na tela e ganha o branco translúcido
 * depois (pen "Barra · rolada"). Quem decide é o sentinela do fim da capa, não um ouvinte de rolagem.
 */
test.describe('a barra sobre a imagem do topo', () => {
	for (const rota of ['/?motion=0', '/duvidas']) {
		test(`em ${rota} ela é transparente no topo e ganha fundo depois da capa`, async ({ page }) => {
			await page.goto(rota)
			const barra = page.locator('.barra')
			await expect(barra).not.toHaveAttribute('data-rolada')
			expect(await barra.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')

			await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 2, behavior: 'instant' }))
			await expect(barra).toHaveAttribute('data-rolada', '')
			await expect
				.poll(() => barra.evaluate(el => getComputedStyle(el).backgroundColor))
				.toBe('rgba(255, 255, 255, 0.8)')

			await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
			await expect(barra).not.toHaveAttribute('data-rolada')
		})
	}

	// a cópia da página que sai (`lib/saida.ts`) fica no topo do `body` com o sentinela dela dentro:
	// a barra da rota nova tem de vigiar o sentinela da própria página, e não o primeiro do documento
	test('depois de trocar de rota pela barra, ela segue a capa da página nova', async ({ page }) => {
		for (const rota of ['/duvidas', '/como-funciona']) await page.goto(rota)
		await page.waitForLoadState('networkidle')
		await page
			.getByRole('navigation', { name: 'Seções' })
			.getByRole('link', { name: 'Dúvidas', exact: true })
			.click()
		await expect(page).toHaveURL(/\/duvidas$/)
		await expect(page.locator('.rota-saindo')).toHaveCount(0)

		const barra = page.locator('.barra')
		await expect(barra).not.toHaveAttribute('data-rolada')
		await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 2, behavior: 'instant' }))
		await expect(barra).toHaveAttribute('data-rolada', '')
		await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
		await expect(barra).not.toHaveAttribute('data-rolada')
	})

	test('nas internas o logo é o branco no topo e o claro depois de rolar', async ({ page }) => {
		await page.goto('/como-funciona')
		const visivel = () =>
			page.evaluate(() =>
				[...document.querySelectorAll<HTMLImageElement>('.barra .marca-dw img')]
					.filter(img => getComputedStyle(img).display !== 'none')
					.map(img => img.getAttribute('src') ?? ''),
			)
		expect((await visivel()).join()).toContain('dw-imoveis-horizontal-branco')
		await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 2, behavior: 'instant' }))
		await expect(page.locator('.barra')).toHaveAttribute('data-rolada', '')
		expect((await visivel()).join()).toContain('dw-imoveis-horizontal-cores')
	})
})

/**
 * Texto branco sobre foto com véu: o branco cheio tem 4,5:1 e o segundo tom (branco a 70%), que é
 * texto grande, 3:1. O fundo é lido com o texto transparente, no pixel mais claro atrás de cada
 * linha (percentil 98 da luminância, o mesmo método da medição no pen), e o segundo tom é
 * composto sobre esse pixel.
 */
const lin = (c: number) => {
	const v = c / 255
	return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const luminancia = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)

async function contrasteSobreFoto(page: Page, secao: string, alvos: { seletor: string; minimo: number }[]) {
	await page.locator(secao).evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
	await page.waitForLoadState('networkidle')
	// a foto do hero e das capas é `img` (`FotoDeCapa`): sem ela carregada, o contraste seria medido
	// sobre o navy da textura e passaria à toa
	const semFoto = await page.evaluate(async sel => {
		const imgs = [...document.querySelectorAll<HTMLImageElement>(`${sel} img`)]
		await Promise.all(imgs.map(img => img.decode().catch(() => undefined)))
		return imgs.filter(img => !img.complete || img.naturalWidth === 0).map(img => img.currentSrc || img.src)
	}, secao)
	expect(semFoto).toEqual([])
	const medidas = await page.evaluate(
		lista =>
			lista.map(({ seletor }) => {
				const el = document.querySelector(seletor) as HTMLElement
				const [r, g, b, a = 1] = (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).map(Number)
				return {
					cor: [r, g, b, a],
					caixas: [...el.getClientRects()].map(c => ({ x: c.left, y: c.top, w: c.width, h: c.height })),
				}
			}),
		alvos,
	)
	const estilo = await page.addStyleTag({
		// o risco lima do link é desenho, não fundo: sai junto com o texto
		content: `${secao} * { color: transparent !important; } ${secao} .lp-mais { background: none !important; }`,
	})
	const png = PNG.sync.read(await page.screenshot())
	await estilo.evaluate(el => (el as Element).remove())
	alvos.forEach(({ seletor, minimo }, k) => {
		const { cor, caixas } = medidas[k]
		for (const c of caixas) {
			const pixels: number[][] = []
			for (let y = Math.max(0, Math.round(c.y)); y < Math.min(png.height, c.y + c.h); y++)
				for (let x = Math.max(0, Math.round(c.x)); x < Math.min(png.width, c.x + c.w); x++) {
					const i = (y * png.width + x) * 4
					pixels.push([png.data[i], png.data[i + 1], png.data[i + 2]])
				}
			expect(pixels.length, seletor).toBeGreaterThan(0)
			pixels.sort((p, q) => luminancia(p) - luminancia(q))
			const fundo = pixels[Math.floor(pixels.length * 0.98)]
			const alfa = cor[3]
			const texto = cor.slice(0, 3).map((v, i) => v * alfa + fundo[i] * (1 - alfa))
			const [m, n] = [luminancia(texto), luminancia(fundo)].sort((p, q) => q - p)
			const razao = (m + 0.05) / (n + 0.05)
			expect(razao, `${seletor} ${JSON.stringify({ cor, fundo })}`).toBeGreaterThanOrEqual(minimo)
		}
	})
}

const BRANCO = 4.5
const SEGUNDO_TOM = 3

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 },
]) {
	test.describe(`contraste do texto sobre as fotos em ${viewport.width}px`, () => {
		test.use({ viewport })

		test('home: Quem atende', async ({ page }) => {
			await page.goto('/?motion=0')
			await contrasteSobreFoto(page, '.lp-quem', [
				{ seletor: '.lp-quem .lp-rotulo', minimo: BRANCO },
				{ seletor: '.lp-quem .lp-forte', minimo: BRANCO },
				{ seletor: '.lp-quem .lp-suave', minimo: SEGUNDO_TOM },
				{ seletor: '.lp-quem-frase', minimo: BRANCO },
				{ seletor: '.lp-quem .lp-mais', minimo: BRANCO },
			])
		})

		for (const rota of ['/como-funciona', '/colaboradores', '/duvidas']) {
			test(`${rota}: a capa`, async ({ page }) => {
				await page.goto(rota)
				await contrasteSobreFoto(page, '.lp-capa', [
					{ seletor: '.lp-capa .lp-rotulo', minimo: BRANCO },
					{ seletor: '.lp-capa .lp-forte', minimo: BRANCO },
					{ seletor: '.lp-capa .lp-suave', minimo: SEGUNDO_TOM },
					{ seletor: '.lp-capa-frase', minimo: BRANCO },
				])
			})
		}
	})
}

// larguras de tablet: margem fluida, rodapés empilhados e nada estourando para os lados
test.describe('larguras de tablet', () => {
	// 390 e 1440 também: a textura da abertura (`inset: -32px`) e a parallax andam além das bordas
	for (const rota of ['/', '/como-funciona', '/colaboradores', '/duvidas', '/contato']) {
		for (const width of [390, 820, 1024, 1180, 1280, 1440]) {
			test(`${rota} em ${width}px não tem rolagem horizontal`, async ({ page }) => {
				await page.setViewportSize({ width, height: 900 })
				await page.goto(rota)
				const folga = await page.evaluate(
					() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
				)
				expect(folga).toBe(0)
				// nenhum filho do rodapé passa da borda da tela
				const estoura = await page.evaluate(
					() =>
						[...document.querySelectorAll('.lp-fecho *, .lp-fecho-rota *')].filter(
							e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5,
						).length,
				)
				expect(estoura).toBe(0)
			})
		}
	}

	for (const width of [820, 1024, 1180, 1280]) {
		test(`/ em ${width}px o rodapé de cada card cabe`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 })
			await page.goto('/')
			const cortados = await page
				.locator('.lp-card .imovel-pe')
				.evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth).length)
			expect(cortados).toBe(0)
		})
	}

	test('a grade de imóveis tem 2 colunas de 820 a 1179 e 3 a partir de 1180', async ({ page }) => {
		const colunas = async (width: number) => {
			await page.setViewportSize({ width, height: 900 })
			await page.goto('/')
			return page
				.locator('.lp-grade')
				.first()
				.evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length)
		}
		expect(await colunas(819)).toBe(1)
		expect(await colunas(820)).toBe(2)
		expect(await colunas(1179)).toBe(2)
		expect(await colunas(1180)).toBe(3)
	})

	test('o logo da barra mede 175×44 e o do /contato não é esticado', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 })
		await page.goto('/')
		// a home abre com o logo branco (a barra sobre a foto): mede o que está à vista
		const barra = await page.locator('.barra .marca-dw img').filter({ visible: true }).first().boundingBox()
		expect(Math.round(barra?.width ?? 0)).toBe(175)
		expect(Math.round(barra?.height ?? 0)).toBe(44)
		await page.goto('/contato')
		const logo = await page.locator('.marca-dw img').first().boundingBox()
		expect(Math.round(logo?.width ?? 0)).toBe(56)
		expect(Math.round(logo?.height ?? 0)).toBe(56)
	})
})

// review da #209: o kit de movimento (`components/motion`) com a rolagem suave e a troca de rota
test.describe('o movimento até o fim da página e entre rotas', () => {
	/** O que do kit ainda está fora do lugar: deslocado, apagado ou recortado. */
	const foraDoLugar = () =>
		[...document.querySelectorAll('[data-mv], [data-mv] *, .mv-imagem, .mv-imagem *')]
			.filter(el => {
				const cs = getComputedStyle(el)
				return (
					!['none', '0px', '0px 0%', '0px 0px'].includes(cs.translate) ||
					!['none', '1'].includes(cs.scale) ||
					Number(cs.opacity) < 1 ||
					cs.clipPath.startsWith('inset(100%')
				)
			})
			.map(el => `${el.tagName}.${el.className}: ${(el.textContent ?? '').slice(0, 30)}`)

	for (const viewport of [
		{ width: 1440, height: 900 },
		{ width: 390, height: 844 },
	]) {
		for (const rota of ['/', '/como-funciona', '/colaboradores', '/duvidas']) {
			// o último bloco da página (as credenciais do fecho) nunca passava dos 85% da tela: ficava apagado
			test(`${rota} em ${viewport.width}px: rolada até o fim, nada do kit fica escondido`, async ({
				page,
			}) => {
				await page.setViewportSize(viewport)
				await page.goto(`${rota}?motion=1`)
				await expect(page.locator('html')).toHaveAttribute('data-motion-pronto', '')
				const fim = await page.evaluate(() => document.documentElement.scrollHeight)
				for (let y = 0; y <= fim; y += 300) {
					await page.evaluate(t => window.scrollTo({ top: t, behavior: 'instant' }), y)
					await page.waitForTimeout(30)
				}
				await page.evaluate(() => window.scrollTo({ top: 1e6, behavior: 'instant' }))
				await expect.poll(() => page.evaluate(foraDoLugar), { timeout: 5000 }).toEqual([])
			})
		}
	}

	test.describe('com movimento reduzido', () => {
		test.use({ contextOptions: { reducedMotion: 'reduce' } })

		// `?motion=1` é do endereço: a rota seguinte, sem ele, volta ao movimento reduzido
		test('o ?motion=1 não segue para a rota seguinte', async ({ page }) => {
			await page.goto('/?motion=1')
			await expect(page.locator('html')).toHaveClass(/forca-motion/)
			await page
				.getByRole('navigation', { name: 'Seções' })
				.getByRole('link', { name: 'Dúvidas', exact: true })
				.click()
			await expect(page).toHaveURL('/duvidas')
			await expect(page.locator('html')).not.toHaveClass(/forca-motion/)
			await expect(page.locator('html')).not.toHaveClass(/js-motion/)
		})

		test('o botão do app no hero não anda no hover', async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 })
			await page.goto('/')
			await expect(page.locator('html')).toHaveAttribute('data-motion-pronto', '')
			const botao = page.locator('.lp-hero-acao').first()
			const antes = await botao.boundingBox()
			await botao.hover()
			await page.waitForTimeout(600)
			expect(await botao.boundingBox()).toEqual(antes)
		})
	})

	// a página que desistiu do movimento (JavaScript depois dos 4 s) fica parada.
	// O `next dev` segura o script em linha atrás dos chunks, então o atraso de rede não reproduz a
	// corrida: aqui o temporizador "dispara" assim que o script põe a classe, antes de hidratar
	test('hidratada depois da desistência, a página não religa o movimento', async ({ page }) => {
		await page.addInitScript(() => {
			const vigia = new MutationObserver(() => {
				const html = document.documentElement
				if (!html.classList.contains('js-motion') || 'motionPronto' in html.dataset) return
				html.dataset.motionDesistiu = ''
				html.classList.remove('js-motion')
				vigia.disconnect()
			})
			vigia.observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] })
		})
		await page.goto('/?motion=1')
		await expect(page.locator('html')).toHaveAttribute('data-motion-pronto', '')
		await expect(page.locator('html')).toHaveAttribute('data-motion-desistiu', '')
		await page.waitForTimeout(300)
		await expect(page.locator('html')).not.toHaveClass(/js-motion/)
	})
})
