import { expect, type Page, test } from '@playwright/test'
import { montarApiDoDesktop } from './apoio-desktop'

/**
 * O app no desktop (task 106.2, D-12): a partir de 768 de largura e com ponteiro fino, o #raiz cresce 1,25 numa coluna
 * de 488. O gatilho é o ponteiro, e não a altura: o teclado do aparelho encolhe a janela e não pode ligar nem desligar o
 * zoom. A API é interceptada no navegador (`apoio-desktop.ts`): o spec não usa o banco. Pela config padrão, porém, o
 * webServer semeia o 5437 (`seed-app.ts`, com TRUNCATE) antes de qualquer spec; sem o banco, rode por uma config só com
 * o Vite.
 */
const ABERTURA = 'Encontrar meu imóvel'

async function medidas(page: Page) {
	await page.goto('/abertura')
	const botao = await page.getByRole('button', { name: ABERTURA }).boundingBox()
	const raiz = await page.locator('#raiz').boundingBox()
	return { botao: botao?.height, raiz: raiz?.width }
}

/** O maior `scrollTop` entre o documento e tudo o que está dentro da tela: quem rolou, rolou. */
const rolado = (page: Page) =>
	page.evaluate(() =>
		Math.max(
			window.scrollY,
			document.scrollingElement?.scrollTop ?? 0,
			...[...document.querySelectorAll('main, main *')].map(e => e.scrollTop),
		),
	)

/** Onde a rolagem está: a do documento e a da lista (o `[data-rola]` da tela). Nenhuma das duas pode mexer à toa. */
const posicoes = (page: Page) =>
	page.evaluate(() => ({
		documento: window.scrollY,
		lista: document.querySelector('[data-rola]')?.scrollTop ?? -1,
	}))

/** O navegador rola o foco no quadro seguinte: espera dois, como `focosEscondidos`. */
const esperarQuadros = (page: Page) =>
	page.evaluate(() => new Promise(feito => requestAnimationFrame(() => requestAnimationFrame(feito))))

/**
 * Anda de Tab por tudo o que vem antes da barra de baixo, e depois de volta de Shift+Tab. Devolve cada foco que ficou
 * escondido atrás da barra de baixo (`bottom > barra.top`). A tela rola por dentro e a barra fica fora da área que rola,
 * então o foco nunca devia chegar lá: é a regressão contra voltar a rolagem para o documento.
 */
async function focosEscondidos(page: Page, minimo: number): Promise<string[]> {
	const esconde: string[] = []
	let passos = 0
	const passo = async (tecla: 'Tab' | 'Shift+Tab') => {
		await page.keyboard.press(tecla)
		const r = await page.evaluate(async () => {
			// o foco rola a janela no quadro seguinte, e não na hora do Tab
			await new Promise(feito => requestAnimationFrame(() => requestAnimationFrame(feito)))
			const a = document.activeElement as HTMLElement
			const barra = document.querySelector('nav[aria-label="Menu do aplicativo"]')
			const caixa = a.getBoundingClientRect()
			return {
				nome: (a.getAttribute('aria-label') ?? a.textContent ?? a.tagName).trim().slice(0, 30),
				naBarra: Boolean(barra?.contains(a)),
				fundo: caixa.bottom,
				topoDaBarra: barra?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
			}
		})
		if (r.naBarra) return true
		passos++
		if (r.fundo > r.topoDaBarra + 0.5)
			esconde.push(`${tecla} "${r.nome}": fundo ${r.fundo} > barra ${r.topoDaBarra}`)
		return false
	}
	for (let i = 0; i < 30 && !(await passo('Tab')); i++);
	const indo = passos
	expect(indo).toBeGreaterThanOrEqual(minimo)
	for (let i = 0; i < indo; i++) await passo('Shift+Tab')
	return esconde
}

test.describe('computador (ponteiro fino)', () => {
	test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false })

	test('a 1440 × 900 o botão mede 75 e a coluna 488', async ({ page }) => {
		await montarApiDoDesktop(page, { comSessao: false })
		expect(await medidas(page)).toEqual({ botao: 75, raiz: 488 })
	})

	test('a janela baixa com mouse mantém o zoom', async ({ page }) => {
		await montarApiDoDesktop(page, { comSessao: false })
		await page.setViewportSize({ width: 1440, height: 400 })
		expect(await medidas(page)).toEqual({ botao: 75, raiz: 488 })
	})

	test('a 768 × 1024 com mouse o zoom continua', async ({ page }) => {
		await montarApiDoDesktop(page, { comSessao: false })
		await page.setViewportSize({ width: 768, height: 1024 })
		expect(await medidas(page)).toEqual({ botao: 75, raiz: 488 })
	})

	test('a roda do mouse na margem, fora da coluna, rola a lista do Explorar', async ({ page }) => {
		await montarApiDoDesktop(page, { comSessao: true })
		await page.goto('/explorar')
		await expect(page.getByText('Residencial 12')).toBeAttached()
		await page.mouse.move(100, 450)
		await page.mouse.wheel(0, 600)
		await expect.poll(() => rolado(page)).toBeGreaterThan(0)
	})

	test('a roda do mouse na margem rola uma tela com a barra de baixo (Perfil), e a barra fica no pé', async ({
		page,
	}) => {
		await montarApiDoDesktop(page, { comSessao: true })
		await page.goto('/perfil')
		await expect(page.getByRole('heading', { name: 'Perfil' })).toBeVisible()
		// o Perfil é curto: um espaçador no conteúdo faz a tela passar da janela, como as telas com mais dados
		await page.evaluate(() => {
			const espaco = document.createElement('div')
			espaco.style.height = '2000px'
			espaco.style.flexShrink = '0'
			document.querySelector('main > div:nth-child(2)')?.append(espaco)
		})
		await page.mouse.move(100, 450)
		await page.mouse.wheel(0, 600)
		await expect.poll(() => rolado(page)).toBeGreaterThan(0)
		const barra = await page.getByRole('navigation', { name: 'Menu do aplicativo' }).boundingBox()
		expect((barra?.y ?? 0) + (barra?.height ?? 0)).toBeCloseTo(900, 0)
	})

	test('o foco do teclado no Explorar nunca fica atrás da barra de baixo', async ({ page }) => {
		await montarApiDoDesktop(page, { comSessao: true })
		await page.goto('/explorar')
		await expect(page.getByText('Residencial 12')).toBeAttached()
		expect(await focosEscondidos(page, 12)).toEqual([])
	})

	test('digitar na busca, ir da busca à faixa (Shift+Tab) e andar entre as abas (Tab) não mexem na rolagem', async ({
		page,
	}) => {
		await montarApiDoDesktop(page, { comSessao: true, estado: 'RECUSADA' })
		await page.goto('/explorar')
		await expect(page.getByText('Residencial 12')).toBeAttached()
		await page.mouse.move(100, 450)
		await page.mouse.wheel(0, 400)
		await expect.poll(() => posicoes(page).then(p => p.lista)).toBeGreaterThan(0)
		const antes = await posicoes(page)
		const busca = page.getByRole('searchbox', { name: 'Buscar por bairro' })
		await busca.focus()
		await page.keyboard.type('Man')
		await esperarQuadros(page)
		expect(await posicoes(page)).toEqual(antes)
		await page.getByRole('button', { name: 'Aviso sobre a sua pré-aprovação' }).click()
		await busca.focus()
		await page.keyboard.press('Tab')
		await page.keyboard.press('Tab')
		await expect(page.getByRole('button', { name: 'Ver detalhes' })).toBeFocused()
		await esperarQuadros(page)
		expect(await posicoes(page)).toEqual(antes)
		const abas = page.getByRole('navigation', { name: 'Menu do aplicativo' }).getByRole('link')
		await abas.first().focus()
		for (let i = 0; i < 3; i++) {
			await page.keyboard.press('Tab')
			await esperarQuadros(page)
			expect(await posicoes(page)).toEqual(antes)
		}
	})

	test('a 1093 × 525 um cartão inteiro cabe na área que rola', async ({ page }) => {
		await page.setViewportSize({ width: 1093, height: 525 })
		// sem faixa: é o Explorar de quem já está aprovado, o de menos cabeçalho
		await montarApiDoDesktop(page, { comSessao: true, estado: 'APROVADA' })
		await page.goto('/explorar')
		await expect(page.getByText('Residencial 12')).toBeAttached()
		await expect(page.getByRole('heading', { name: 'Olá!' })).toBeVisible()
		const lista = await page.locator('[data-rola]').boundingBox()
		const cartao = await page
			.getByRole('link', { name: /Residencial 1(?!\d)/ })
			.first()
			.boundingBox()
		expect(cartao?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(lista?.height ?? 0)
	})

	test('o foco do teclado no Perfil, a 1366 × 560, não fica atrás da barra de baixo', async ({ page }) => {
		await page.setViewportSize({ width: 1366, height: 560 })
		await montarApiDoDesktop(page, { comSessao: true })
		await page.goto('/perfil')
		// os dados chegam depois do título e a tela cresce: o Tab só vale com ela do tamanho final
		await expect(page.getByText('maria@example.com')).toBeVisible()
		expect(await focosEscondidos(page, 1)).toEqual([])
	})
})

test.describe('toque (ponteiro grosso)', () => {
	test.use({ viewport: { width: 1280, height: 750 }, hasTouch: true, isMobile: true })

	test('a 1280 × 750 não há zoom, e o teclado (400 de altura) não muda nada', async ({ page }) => {
		await montarApiDoDesktop(page, { comSessao: false })
		expect(await medidas(page)).toEqual({ botao: 60, raiz: 1280 })
		await page.setViewportSize({ width: 1280, height: 400 })
		expect(await medidas(page)).toEqual({ botao: 60, raiz: 1280 })
	})
})
