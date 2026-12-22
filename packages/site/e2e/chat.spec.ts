import { expect, type Page, test } from '@playwright/test'

const API = 'http://localhost:3101'
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }

/** A API do chat de mentira: cada mensagem recebe a próxima resposta. Devolve o que o site mandou. */
async function comChat(page: Page, ligado: boolean, respostas: { status?: number; corpo: unknown }[] = []) {
	const mandadas: Record<string, unknown>[] = []
	await page.route(`${API}/chat`, rota => rota.fulfill({ headers: CORS, json: { ligado } }))
	await page.route(`${API}/chat/mensagens`, async rota => {
		if (rota.request().method() === 'OPTIONS') return rota.fulfill({ status: 204, headers: CORS })
		mandadas.push(rota.request().postDataJSON())
		const { status = 200, corpo } = respostas.shift() ?? { status: 500, corpo: {} }
		await rota.fulfill({ status, headers: CORS, json: corpo })
	})
	return mandadas
}

test.describe('chat da Duda', () => {
	test('desligado na API, o botão não aparece', async ({ page }) => {
		await comChat(page, false)
		const situacao = page.waitForResponse(`${API}/chat`)
		await page.goto('/duvidas')
		await situacao
		await expect(page.getByRole('button', { name: 'Tirar dúvida' })).toHaveCount(0)
	})

	test('pergunta, resposta, WhatsApp, e a conversa continua depois de recarregar', async ({ page }) => {
		const mandadas = await comChat(page, true, [
			{ corpo: { sessao: 's1', respostas: ['Pode, em muitos casos.'], whatsapp: false } },
			{ corpo: { sessao: 's1', respostas: ['Toque no botão.'], whatsapp: true } },
		])
		await page.goto('/duvidas')
		await page.getByRole('button', { name: 'Tirar dúvida' }).click()
		const janela = page.getByRole('dialog', { name: 'Duda' })
		await expect(janela.getByText('responde com inteligência artificial')).toBeVisible()
		await expect(janela.getByRole('link', { name: 'Como cuidamos dos seus dados' })).toHaveAttribute(
			'href',
			'/privacidade',
		)

		const campo = janela.getByRole('textbox', { name: 'Sua mensagem' })
		await campo.fill('Posso usar o FGTS?')
		await campo.press('Enter')
		await expect(janela.getByText('Pode, em muitos casos.')).toBeVisible()
		await expect(janela.getByRole('link', { name: 'Continuar no WhatsApp' })).toHaveCount(0)
		// sem o link fixo do pé (Gabriel, 21/12): o WhatsApp só vem embaixo da fala em que a Duda chama
		await expect(janela.getByRole('link', { name: /WhatsApp/ })).toHaveCount(0)
		// a foto marca as falas dela: a saudação e a resposta, cada uma depois de uma fala da pessoa
		await expect(janela.locator('img.chat-foto')).toHaveCount(2)

		await page.reload()
		await page.getByRole('button', { name: 'Tirar dúvida' }).click()
		await expect(janela.getByText('Posso usar o FGTS?')).toBeVisible()
		await campo.fill('E no meu caso?')
		await janela.getByRole('button', { name: 'Enviar' }).click()
		await expect(janela.getByRole('link', { name: 'Continuar no WhatsApp' })).toHaveAttribute(
			'href',
			/wa\.me/,
		)
		expect(mandadas).toEqual([
			{ canal: 'SITE', texto: 'Posso usar o FGTS?' },
			{ canal: 'SITE', texto: 'E no meu caso?', sessao: 's1' },
		])
	})

	test('a API recusa: a pessoa recebe o WhatsApp e pode escrever de novo', async ({ page }) => {
		await comChat(page, true, [{ status: 503, corpo: { error: 'CHAT_NO_LIMITE' } }])
		await page.goto('/duvidas')
		await page.getByRole('button', { name: 'Tirar dúvida' }).click()
		const campo = page.getByRole('textbox', { name: 'Sua mensagem' })
		await campo.fill('oi')
		await campo.press('Enter')
		await expect(page.getByText('Não consegui responder agora.')).toBeVisible()
		await expect(page.getByRole('link', { name: 'Continuar no WhatsApp' })).toBeVisible()
		await campo.fill('de novo')
		await expect(page.getByRole('button', { name: 'Enviar' })).not.toHaveAttribute('aria-disabled', 'true')
	})

	test('o balão apresenta a Duda sem cobrir os botões, e dispensado não volta', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await comChat(page, true)
		await page.goto('/')
		const balao = page.getByRole('button', { name: 'Oi, eu sou a Duda! Posso ajudar?' })
		await expect(balao).toBeVisible({ timeout: 15_000 })
		const caixa = async (seletor: string) => {
			const c = await page.locator(seletor).first().boundingBox()
			if (!c) throw new Error(`${seletor} sem caixa`)
			return c
		}
		const doBalao = await caixa('.chat-balao')
		const abrir = await caixa('.chat-abrir')
		expect(doBalao.x).toBeGreaterThanOrEqual(0)
		expect(doBalao.x + doBalao.width).toBeLessThanOrEqual(abrir.x)
		expect(doBalao.y).toBeGreaterThanOrEqual(
			(await caixa('.lp-hero-acoes')).y + (await caixa('.lp-hero-acoes')).height,
		)
		await page.getByRole('button', { name: 'Dispensar a Duda' }).click()
		await expect(balao).toHaveCount(0)
		await page.reload()
		await page.getByRole('button', { name: 'Tirar dúvida' }).waitFor()
		await page.waitForTimeout(5000)
		await expect(balao).toHaveCount(0)
	})

	test('tocar no balão abre a conversa', async ({ page }) => {
		await comChat(page, true)
		await page.goto('/duvidas')
		await page.getByRole('button', { name: 'Oi, eu sou a Duda! Posso ajudar?' }).click({ timeout: 15_000 })
		await expect(page.getByRole('dialog', { name: 'Duda' })).toBeVisible()
		await expect(page.locator('.chat-balao')).toHaveCount(0)
	})

	test('a 390 px ocupa a tela sem rolagem lateral, e o Esc devolve o foco ao botão', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await comChat(page, true)
		await page.goto('/duvidas')
		const abrir = page.getByRole('button', { name: 'Tirar dúvida' })
		await abrir.click()
		const caixa = await page.getByRole('dialog', { name: 'Duda' }).boundingBox()
		expect(caixa).toMatchObject({ x: 0, y: 0, width: 390, height: 844 })
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
		await page.keyboard.press('Escape')
		await expect(page.getByRole('dialog')).toHaveCount(0)
		await expect(abrir).toBeFocused()
	})
})
