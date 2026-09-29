import { devices, expect, type Locator, type Page, test } from '@playwright/test'
import { PNG } from 'pngjs'
import { CAPA_DA_ROTA } from '../lib/capas'
import { conversaSobreImovel, FRASES, IMOVEIS } from '../lib/conteudo'

/**
 * A9 · Landing (supertask de 29/09): o carrossel de empreendimentos embaixo da dobra e a troca
 * de página pela barra.
 *
 * O carrossel anda pelo `scrollLeft` da faixa, então "andou" e "parou" se leem nele.
 */

const janela = (page: Page) => page.getByRole('region', { name: /Empreendimentos à venda/ })

const rolagem = (faixa: Locator) => faixa.evaluate(el => el.scrollLeft)

async function andouEm(faixa: Locator, ms: number) {
	const antes = await rolagem(faixa)
	await faixa.page().waitForTimeout(ms)
	return (await rolagem(faixa)) - antes
}

test.describe('carrossel de empreendimentos', () => {
	test('cada card abre o WhatsApp já falando daquele imóvel', async ({ page }) => {
		await page.goto('/')
		for (const imovel of IMOVEIS) {
			const card = janela(page).getByRole('link', { name: new RegExp(imovel.nome) })
			await expect(card).toHaveCount(1)
			await expect(card).toHaveAttribute('href', conversaSobreImovel(imovel))
		}
	})

	test('a home não tem mais o botão flutuante do WhatsApp', async ({ page }) => {
		await page.goto('/')
		await expect(page.locator('.zap')).toHaveCount(0)
	})

	test('desfila sozinho, da direita para a esquerda', async ({ page }) => {
		await page.goto('/')
		const faixa = janela(page)
		await expect(faixa).toBeVisible()
		expect(await andouEm(faixa, 1200)).toBeGreaterThan(10)
	})

	test('o leitor de tela ouve cada empreendimento uma vez: as cópias do laço ficam de fora', async ({
		page,
	}) => {
		await page.goto('/')
		await expect(janela(page).getByRole('listitem')).toHaveCount(IMOVEIS.length)
		// e as cópias existem de verdade na tela, só escondidas da árvore de acessibilidade
		expect(await janela(page).locator('li').count()).toBeGreaterThanOrEqual(IMOVEIS.length * 2)
	})

	test('para com o mouse em cima e volta a andar quando ele sai', async ({ page }) => {
		await page.goto('/')
		const faixa = janela(page)
		await faixa.hover()
		await page.waitForTimeout(100)
		expect(Math.abs(await andouEm(faixa, 900))).toBeLessThanOrEqual(1)

		await page.mouse.move(5, 5)
		expect(await andouEm(faixa, 900)).toBeGreaterThan(10)
	})

	test('para com o foco de teclado', async ({ page }) => {
		await page.goto('/')
		const faixa = janela(page)
		await faixa.focus()
		await page.waitForTimeout(100)
		expect(Math.abs(await andouEm(faixa, 900))).toBeLessThanOrEqual(1)
	})

	// o card é link: o Tab entra nele, e um card com foco não pode sair andando da tela
	test('para com o foco de teclado num card', async ({ page }) => {
		await page.goto('/')
		const faixa = janela(page)
		await faixa.focus()
		await page.keyboard.press('Tab')
		await expect(faixa.getByRole('link').first()).toBeFocused()
		await page.waitForTimeout(100)
		expect(Math.abs(await andouEm(faixa, 900))).toBeLessThanOrEqual(1)
	})

	// Numa tela de 120 Hz o passo de um quadro (32 px/s ÷ 120) fica abaixo de meio pixel: na emenda
	// o laço escrevia ~0,3, o navegador arredondava para 0, a rolagem saltava para o fim do período,
	// e o laço lia esse salto como "alguém rolou" e recomeçava do fim — para sempre. O relógio dos
	// quadros é simulado a 120 e 144 Hz; o Chromium sem cabeça pinta a 60.
	for (const hz of [120, 144]) {
		test(`passa da emenda do laço numa tela de ${hz} Hz`, async ({ page }) => {
			await page.addInitScript(hz => {
				const original = window.requestAnimationFrame.bind(window)
				let t = 0
				window.requestAnimationFrame = cb =>
					original(() => {
						t += 1000 / hz
						cb(t)
					})
			}, hz)
			await page.goto('/')
			const faixa = janela(page)
			await expect(faixa).toBeVisible()
			await expect
				.poll(() => faixa.evaluate(el => el.querySelectorAll('[data-grupo]').length))
				.toBeGreaterThan(1)
			const periodo = await faixa.evaluate(el => {
				const grupos = el.querySelectorAll<HTMLElement>('[data-grupo]')
				return grupos[1].offsetLeft - grupos[0].offsetLeft
			})
			// alguém deixou a faixa a 4 px da emenda; ela espera 2,5 s do relógio simulado, que anda
			// mais devagar que o de verdade, e volta a andar
			await faixa.evaluate((el, p) => {
				el.scrollLeft = p - 4
			}, periodo)
			await expect.poll(() => rolagem(faixa), { timeout: 12_000 }).toBeLessThan(periodo / 2)
			expect(await andouEm(faixa, 1000)).toBeGreaterThan(5)
		})
	}

	test.describe('no celular', () => {
		const { defaultBrowserType: _, ...pixel7 } = devices['Pixel 7']
		test.use(pixel7)

		// o toque dá foco ao que tocou: ao card, que é link, ou à própria faixa, que tem `tabIndex`.
		// Se o foco pausasse, o primeiro toque parava a faixa até a pessoa tocar fora dela. O Chrome
		// de celular puxa o toque para o link mais perto, então o toque cai num card de qualquer
		// jeito; a conversa que ele abre numa aba nova fica bloqueada aqui.
		test('volta a andar depois de soltar o dedo, mesmo com o foco que o toque deu à faixa', async ({
			page,
		}) => {
			await page.context().route(/wa\.me/, rota => rota.abort())
			await page.goto('/')
			const faixa = janela(page)
			await faixa.tap()
			await expect.poll(() => faixa.evaluate(el => el.contains(document.activeElement))).toBe(true)
			await page.waitForTimeout(3000)
			expect(await andouEm(faixa, 1200)).toBeGreaterThan(10)
		})

		// A inércia do dedo continua rolando a faixa depois do `touchend`, e no iOS ela passa dos
		// 2,5 s de espera numa varrida forte. Escrever o `scrollLeft` nesse meio corta a inércia no
		// Safari e dá o tranco de sentido. O laço só volta quando a rolagem de fora assenta.
		test('não escreve na rolagem enquanto a inércia do dedo ainda corre', async ({ page }) => {
			await page.addInitScript(() => {
				const w = window as unknown as { __escritasDoLaco: number; __inercia: boolean }
				w.__escritasDoLaco = 0
				w.__inercia = false
				const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft') as PropertyDescriptor
				Object.defineProperty(Element.prototype, 'scrollLeft', {
					...d,
					set(v: number) {
						if (!w.__inercia) w.__escritasDoLaco++
						d.set?.call(this, v)
					},
				})
			})
			await page.goto('/')
			const faixa = janela(page)
			await faixa.tap()
			const escritas = await faixa.evaluate(async el => {
				const w = window as unknown as { __escritasDoLaco: number; __inercia: boolean }
				const rolar = (v: number) => {
					w.__inercia = true
					el.scrollLeft = v
					w.__inercia = false
				}
				const meio = el.scrollWidth / 4
				rolar(meio)
				// 4 s de inércia para trás, 1 px por quadro
				const inicio = performance.now()
				let depoisDaEspera = 0
				await new Promise<void>(fim => {
					const passo = (agora: number) => {
						if (agora - inicio > 2600 && !depoisDaEspera) depoisDaEspera = w.__escritasDoLaco
						if (agora - inicio > 4000) return fim()
						rolar(meio - (agora - inicio) / 16)
						requestAnimationFrame(passo)
					}
					requestAnimationFrame(passo)
				})
				return w.__escritasDoLaco - depoisDaEspera
			})
			expect(escritas).toBe(0)
			// e assentada a rolagem, volta a andar
			await page.waitForTimeout(2800)
			expect(await andouEm(faixa, 1200)).toBeGreaterThan(10)
		})
	})

	test.describe('com movimento reduzido', () => {
		test.use({ contextOptions: { reducedMotion: 'reduce' } })

		test('fica parado e rola à mão', async ({ page }) => {
			await page.goto('/')
			const faixa = janela(page)
			await expect(faixa).toBeVisible()
			await page.waitForTimeout(300)
			expect(await andouEm(faixa, 1200)).toBe(0)

			await faixa.evaluate(el => el.scrollBy({ left: 180 }))
			await expect.poll(() => rolagem(faixa)).toBeGreaterThan(100)
		})
	})

	test.describe('em 820×760', () => {
		test.use({ viewport: { width: 820, height: 760 } })

		// a regra da home: uma tela só, sem rolagem, com a faixa inteira dentro dela — testada com
		// as três frases, porque a mais longa quebra em mais linhas
		test('a home cabe inteira, com a faixa, sem rolagem', async ({ page }) => {
			await page.goto('/')
			for (const frase of FRASES) {
				await page.locator('.dobra h1').evaluate((h1, texto) => {
					h1.textContent = texto
				}, frase)
				const medida = await page.evaluate(() => {
					const dobra = document.querySelector('.dobra') as HTMLElement
					const faixa = document.querySelector('.carrossel') as HTMLElement
					return {
						rolagem: document.documentElement.scrollHeight - window.innerHeight,
						dobraTransborda: dobra.scrollHeight - dobra.clientHeight,
						fimDaFaixa: faixa.getBoundingClientRect().bottom - window.innerHeight,
					}
				})
				expect(medida, frase).toEqual({ rolagem: 0, dobraTransborda: 0, fimDaFaixa: 0 })
			}
		})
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

	// a cópia é um `cloneNode`: sem cuidado, as animações dela recomeçam (a frase da home some e
	// volta) e a rolagem não vem junto (a faixa de empreendimentos pula para o começo)
	test('a cópia da página que sai fica como estava: frase à vista e faixa no mesmo ponto', async ({
		page,
	}) => {
		await page.waitForTimeout(1500)
		const copia = (await page.evaluate(() => {
			return new Promise<{ antes: number; depois: number; opacidade: number }>(resolve => {
				const faixa = document.querySelector('.troca-rota .carrossel-janela') as HTMLElement
				let antes = 0
				addEventListener(
					'click',
					() => {
						antes = faixa.scrollLeft
						const passo = () => {
							const noClone = document.querySelector<HTMLElement>('.rota-saindo .carrossel-janela')
							const frase = document.querySelector<HTMLElement>('.rota-saindo .dobra h1')
							if (noClone && frase)
								resolve({
									antes,
									depois: noClone.scrollLeft,
									opacidade: Number(getComputedStyle(frase).opacity),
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
		expect(copia.antes).toBeGreaterThan(10)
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

/**
 * O véu da capa garante 4,5:1 para o texto da dobra seja qual for a mídia atrás. O pior caso é
 * um quadro branco puro, já com o teto de brilho (`--teto`) em cima: a mídia vira branco, e o
 * fundo de cada linha de texto é lido nos pixels da captura, logo ao lado da linha.
 */
test.describe('contraste do texto da dobra sobre um quadro branco', () => {
	const luminancia = ([r, g, b]: number[]) => {
		const lin = (c: number) => {
			const v = c / 255
			return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
		}
		return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
	}
	const contraste = (a: number[], b: number[]) => {
		const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m)
		return (x + 0.05) / (y + 0.05)
	}

	for (const viewport of [
		{ width: 375, height: 667 },
		{ width: 412, height: 915 },
		{ width: 820, height: 760 },
		{ width: 1280, height: 800 },
	]) {
		test(`${viewport.width}×${viewport.height}`, async ({ page }) => {
			await page.setViewportSize(viewport)
			await page.goto('/?motion=0')
			await page.addStyleTag({
				content: `.slide { background: #fff !important; opacity: 1 !important; transition: none !important; }
					.dobra h1 { animation: none !important; } .carrossel { visibility: hidden !important; }`,
			})
			await page.waitForTimeout(300)
			const linhas = await page.evaluate(() =>
				['.dobra h1', '.dobra-sub', '.cred span > span'].flatMap(seletor =>
					[...document.querySelectorAll<HTMLElement>(seletor)].flatMap(el => {
						const cor = (getComputedStyle(el).color.match(/\d+/g) ?? []).slice(0, 3).map(Number)
						return [...el.getClientRects()].map(r => ({
							seletor,
							cor,
							pontos: [
								[r.left - 3, r.top + r.height / 2],
								[r.right + 3, r.top + r.height / 2],
							],
						}))
					}),
				),
			)
			const png = PNG.sync.read(await page.screenshot({ fullPage: true }))
			const pixel = ([x, y]: number[]) => {
				const i = (Math.round(y) * png.width + Math.min(png.width - 1, Math.max(0, Math.round(x)))) * 4
				return [png.data[i], png.data[i + 1], png.data[i + 2]]
			}
			const piores = linhas.map(l => ({
				seletor: l.seletor,
				contraste: Math.min(...l.pontos.map(p => contraste(l.cor, pixel(p)))),
			}))
			const pior = piores.reduce((a, b) => (b.contraste < a.contraste ? b : a))
			expect(pior.contraste, JSON.stringify(pior)).toBeGreaterThanOrEqual(4.5)
		})
	}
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

	test('o botão de descer rola até a seção, e não pula para ela', async ({ page }) => {
		await page.goto('/colaboradores')
		await page.waitForLoadState('networkidle')
		const quadros = rolagemPorQuadro(page, 1200)
		await page.locator('.story-scroll-hint').click({ force: true })
		const ys = await quadros
		const alvo = ys.at(-1) ?? 0
		expect(alvo).toBeGreaterThan(300)
		// passou por posições intermediárias: é rolagem, não salto
		expect(new Set(ys.filter(y => y > 0 && y < alvo)).size).toBeGreaterThan(3)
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

	test.describe('com movimento reduzido', () => {
		test.use({ contextOptions: { reducedMotion: 'reduce' } })

		test('o botão de descer vai direto, sem animar a rolagem', async ({ page }) => {
			await page.goto('/colaboradores')
			await page.waitForLoadState('networkidle')
			const quadros = rolagemPorQuadro(page, 600)
			await page.locator('.story-scroll-hint').click({ force: true })
			const ys = await quadros
			const alvo = ys.at(-1) ?? 0
			expect(alvo).toBeGreaterThan(300)
			expect(ys.filter(y => y > 0 && y < alvo)).toEqual([])
		})
	})
})
