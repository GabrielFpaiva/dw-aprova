import { expect, type Page, test } from '@playwright/test'
import { PNG } from 'pngjs'
import { CAPA_DA_ROTA } from '../lib/capas'
import { conversaSobreImovel, IMOVEIS } from '../lib/conteudo'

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
			await page.goto('/')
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

	// o prédio se mede pela área abaixo da barra: medido pela tela inteira, em tela baixa o telhado
	// subia até o botão (1366×768: ~86px por cima dele)
	for (const viewport of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
		{ width: 1440, height: 900 },
	]) {
		for (const motion of ['0', '1']) {
			test(`em ${viewport.width}×${viewport.height} (motion=${motion}) o telhado fica abaixo do botão`, async ({
				page,
			}) => {
				await page.setViewportSize(viewport)
				await page.goto(`/?motion=${motion}`)
				await expect(
					page.locator(`.lp-hero[data-movimento="${motion === '1' ? 'sim' : 'nao'}"]`),
				).toHaveCount(1)
				await page.locator('.lp-hero-predio').evaluate(img => (img as HTMLImageElement).decode())
				const medida = await page.evaluate(() => ({
					fimDoBotao: (document.querySelector('.lp-hero-acao') as HTMLElement).getBoundingClientRect().bottom,
					telhado: (document.querySelector('.lp-hero-predio') as HTMLElement).getBoundingClientRect().top,
				}))
				expect(medida.telhado - medida.fimDoBotao, JSON.stringify(medida)).toBeGreaterThanOrEqual(24)
			})
		}
	}

	// em tela de desktop mais baixa que a do pen o texto encolhe com a altura, para o prédio não virar
	// só a ponta do telhado: a parte à vista dele fica em pelo menos 45% da que se vê em 1440×900
	test('em tela baixa de desktop o prédio continua à vista', async ({ page }) => {
		const alturaDoPredio = async (width: number, height: number) => {
			await page.setViewportSize({ width, height })
			await page.goto('/?motion=0')
			await expect(page.locator('.lp-hero[data-movimento="nao"]')).toHaveCount(1)
			await page.locator('.lp-hero-predio').evaluate(img => (img as HTMLImageElement).decode())
			return page.evaluate(
				() =>
					window.innerHeight -
					(document.querySelector('.lp-hero-predio') as HTMLElement).getBoundingClientRect().top,
			)
		}
		const referencia = await alturaDoPredio(1440, 900)
		for (const [width, height] of [
			[1366, 768],
			[1280, 720],
		]) {
			const altura = await alturaDoPredio(width, height)
			expect(altura / referencia, `${width}×${height}: ${altura} de ${referencia}`).toBeGreaterThanOrEqual(
				0.45,
			)
		}
	})

	// o céu é claro: o segundo tom do título é texto grande (3:1) e o subtítulo é texto comum (4,5:1).
	// O fundo é lido na captura com o texto do hero transparente, na média da caixa de cada linha.
	for (const viewport of [
		{ width: 1440, height: 900 },
		{ width: 390, height: 844 },
	]) {
		test(`em ${viewport.width}×${viewport.height} o texto do hero tem contraste sobre o céu`, async ({
			page,
		}) => {
			await page.setViewportSize(viewport)
			await page.goto('/?motion=0')
			await expect(page.locator('.lp-hero[data-movimento="nao"]')).toHaveCount(1)
			await page.locator('.lp-hero-ceu').evaluate(img => (img as HTMLImageElement).decode())
			const alvos = [
				{ seletor: '#hero-titulo .lp-suave', minimo: 3 },
				{ seletor: '.lp-hero-sub', minimo: 4.5 },
			]
			const medidas = await page.evaluate(
				lista =>
					lista.map(({ seletor }) => {
						const el = document.querySelector(seletor) as HTMLElement
						return {
							cor: (getComputedStyle(el).color.match(/\d+/g) ?? []).slice(0, 3).map(Number),
							caixas: [...el.getClientRects()].map(r => ({ x: r.left, y: r.top, w: r.width, h: r.height })),
						}
					}),
				alvos,
			)
			await page.addStyleTag({
				content: '.lp-hero-texto, .lp-hero-texto * { color: transparent !important; }',
			})
			const png = PNG.sync.read(await page.screenshot())
			const lin = (c: number) => {
				const v = c / 255
				return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
			}
			const luminancia = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
			alvos.forEach(({ seletor, minimo }, k) => {
				const { cor, caixas } = medidas[k]
				for (const c of caixas) {
					const soma = [0, 0, 0]
					let n = 0
					for (let y = Math.round(c.y); y < c.y + c.h; y++)
						for (let x = Math.round(c.x); x < c.x + c.w; x++) {
							const i = (y * png.width + x) * 4
							soma[0] += png.data[i]
							soma[1] += png.data[i + 1]
							soma[2] += png.data[i + 2]
							n++
						}
					const fundo = soma.map(v => v / n)
					const [a, b] = [luminancia(cor), luminancia(fundo)].sort((m, o) => o - m)
					const razao = (a + 0.05) / (b + 0.05)
					expect(razao, `${seletor} ${JSON.stringify({ cor, fundo })}`).toBeGreaterThanOrEqual(minimo)
				}
			})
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
		test('o hero não prende a rolagem e as seções já estão no lugar', async ({ page }) => {
			await page.goto('/')
			// antes da hidratação o CSS já segura a altura e esconde a marca; depois ela nem existe
			await expect(page.locator('.lp-hero[data-movimento="nao"]')).toHaveCount(1)
			const medida = await page.evaluate(() => ({
				alturaHero: (document.querySelector('.lp-hero') as HTMLElement).offsetHeight,
				tela: window.innerHeight,
				marca: document.querySelectorAll('.lp-hero-marca').length,
				animacoes: [...document.querySelectorAll('.lp-revela')].map(el => getComputedStyle(el).animationName),
			}))
			expect(medida.alturaHero).toBe(medida.tela)
			expect(medida.marca).toBe(0)
			expect(medida.animacoes.every(nome => nome === 'none')).toBe(true)
		})
	})

	// quem revisa com `?motion=0` vê a página parada, como com o movimento reduzido do sistema
	test('com ?motion=0 as seções já estão no lugar', async ({ page }) => {
		await page.goto('/?motion=0')
		await expect(page.locator('.lp-hero[data-movimento="nao"]')).toHaveCount(1)
		const animacoes = await page.evaluate(() =>
			[...document.querySelectorAll('.lp-revela')].map(el => getComputedStyle(el).animationName),
		)
		expect(animacoes.length).toBeGreaterThan(0)
		expect(animacoes.every(nome => nome === 'none')).toBe(true)
	})

	test('com movimento, o hero prende por três telas e mostra a marca DW no fim', async ({ page }) => {
		await page.goto('/?motion=1')
		const tela = await page.evaluate(() => window.innerHeight)
		await expect
			.poll(() => page.evaluate(() => (document.querySelector('.lp-hero') as HTMLElement).offsetHeight))
			.toBe(tela * 3)
		await page.evaluate(t => window.scrollTo(0, t * 1.9), tela)
		await expect
			.poll(() => page.locator('.lp-hero-marca').evaluate(el => Number(getComputedStyle(el).opacity)))
			.toBeGreaterThan(0.9)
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

test.describe('as fotos e a rolagem das rotas internas', () => {
	test('a foto de capa das outras rotas já está baixada antes do clique', async ({ page }) => {
		await page.goto('/colaboradores')
		const outras = Object.entries(CAPA_DA_ROTA).flatMap(([href, url]) =>
			href === '/colaboradores' ? [] : [url],
		)
		await expect
			.poll(() =>
				page.evaluate(
					urls =>
						urls.filter(url =>
							performance
								.getEntriesByType('resource')
								.some(e => e.name.endsWith(url) && (e as PerformanceResourceTiming).responseEnd > 0),
						),
					outras,
				),
			)
			.toEqual(outras)
	})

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
		expect((await visivel()).join()).toContain('logo-marca-branco')
		await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 2, behavior: 'instant' }))
		await expect(page.locator('.barra')).toHaveAttribute('data-rolada', '')
		expect((await visivel()).join()).toContain('logo-marca-claro')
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
	await page.evaluate(async sel => {
		const imgs = [...document.querySelectorAll<HTMLImageElement>(`${sel} img`)]
		await Promise.all(imgs.map(img => img.decode().catch(() => undefined)))
	}, secao)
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

		test('home: Por que a DW e Quem atende', async ({ page }) => {
			await page.goto('/?motion=0')
			await contrasteSobreFoto(page, '.lp-porque', [
				{ seletor: '.lp-porque .lp-rotulo', minimo: BRANCO },
				{ seletor: '.lp-porque .lp-forte', minimo: BRANCO },
				{ seletor: '.lp-porque .lp-suave', minimo: SEGUNDO_TOM },
			])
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
	for (const rota of ['/', '/como-funciona', '/colaboradores', '/duvidas']) {
		for (const width of [820, 1024, 1180, 1280]) {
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

	test('o logo da barra mede 91×44 e o do /contato não é esticado', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 })
		await page.goto('/')
		const barra = await page.locator('.barra .marca-dw img').first().boundingBox()
		expect(Math.round(barra?.width ?? 0)).toBe(91)
		expect(Math.round(barra?.height ?? 0)).toBe(44)
		await page.goto('/contato')
		const logo = await page.locator('.marca-dw img').first().boundingBox()
		expect(Math.round(logo?.width ?? 0)).toBe(56)
		expect(Math.round(logo?.height ?? 0)).toBe(56)
	})
})
