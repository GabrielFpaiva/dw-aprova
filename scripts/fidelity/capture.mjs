// scripts/fidelity/capture.mjs — a captura das stories, isolada do resto da régua.
//
// É JavaScript puro, sem API do Bun, porque roda em dois lugares:
//   · importado pelo `run.ts`, dentro do Bun, no macOS e no Linux;
//   · como processo Node no Windows (`node capture.mjs < trabalho.json`), porque ali o Playwright
//     dentro do Bun trava na conexão com o navegador — pipe, CDP e websocket, os três (medido em
//     22/09/2026: `chromium.launch()` estoura o timeout no Bun e sobe em 170 ms no Node).
// Uma implementação só, para as duas rotas não divergirem.

import { pathToFileURL } from 'node:url'

/**
 * @typedef {{ storyId: string, kind: 'components' | 'screens', frame: { width: number, height: number }, out: string }} Trabalho
 * @typedef {{ storyId: string, rawInteractive?: string[], error?: string }} Resultado
 */

/**
 * Abre cada story no Storybook estático, espera as fontes, fotografa e faz a auditoria de DOM:
 * controle interativo fora do catálogo (`selector`) é controle montado à mão.
 *
 * @param {import('playwright').BrowserType} chromium
 * @param {{ baseUrl: string, selector: string | null, trabalhos: Trabalho[] }} pedido
 * @returns {Promise<Resultado[]>}
 */
export async function capturar(chromium, { baseUrl, selector, trabalhos }) {
	const browser = await chromium.launch()
	const resultados = []
	try {
		for (const t of trabalhos) {
			try {
				resultados.push({
					storyId: t.storyId,
					rawInteractive: await capturarUm(browser, baseUrl, selector, t),
				})
			} catch (error) {
				resultados.push({ storyId: t.storyId, error: error instanceof Error ? error.message : String(error) })
			}
		}
	} finally {
		await browser.close()
	}
	return resultados
}

/** @param {import('playwright').Browser} browser @param {string} baseUrl @param {string | null} selector @param {Trabalho} t */
async function capturarUm(browser, baseUrl, selector, t) {
	const page = await browser.newPage({ viewport: t.frame })
	try {
		try {
			await page.goto(`${baseUrl}/iframe.html?id=${t.storyId}&viewMode=story`, { waitUntil: 'networkidle' })
		} catch {
			await page.waitForTimeout(1200)
		}
		await page.evaluate(() => document.fonts.ready)
		const root = page.locator('#storybook-root')
		if ((await root.locator('> *').count()) === 0) throw new Error('a story não renderizou nada')

		const child = root.locator('> *')
		if (t.kind === 'components' && (await child.count()) === 1) {
			await child.first().screenshot({ path: t.out, omitBackground: true, animations: 'disabled' })
		} else {
			await page.screenshot({ path: t.out, clip: { x: 0, y: 0, ...t.frame }, animations: 'disabled' })
		}

		// Auditoria de DOM: interativo fora do catálogo é controle montado à mão, e as pistas
		// de pixel podem até pontuar verde nele. Estrutural, não dilui.
		if (t.kind !== 'screens' || !selector) return []
		return await page.evaluate(
			sel =>
				Array.from(
					document.querySelectorAll(
						'#storybook-root input, #storybook-root textarea, #storybook-root select, #storybook-root button',
					),
				)
					.filter(el => !el.closest(sel))
					.map(el => {
						const label = (
							el.getAttribute('aria-label') ??
							el.getAttribute('placeholder') ??
							el.textContent ??
							''
						)
							.trim()
							.slice(0, 40)
						return `${el.tagName.toLowerCase()}${label ? `: ${label}` : ''}`
					}),
			selector,
		)
	} finally {
		await page.close()
	}
}

/** Rodando como processo (Windows): o pedido chega em JSON pelo stdin, os resultados saem pelo stdout. */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const partes = []
	for await (const parte of process.stdin) partes.push(parte)
	const pedido = JSON.parse(Buffer.concat(partes).toString('utf8'))
	const { chromium } = await import('playwright')
	process.stdout.write(JSON.stringify(await capturar(chromium, pedido)))
}
