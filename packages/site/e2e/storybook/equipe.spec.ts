import { expect, test } from '@playwright/test'

/** #235: o painel cortava Desativar entre o breakpoint de cartões e o desktop largo. */
for (const tela of ['admin-a11', 'gerente-d03']) {
	for (const largura of [390, 768, 901, 1024, 1085, 1280, 1440]) {
		test(`${tela} com contato a ${largura} px: todas as ações são alcançáveis`, async ({ page }) => {
			await page.setViewportSize({ width: largura, height: 900 })
			await page.goto(`/iframe.html?id=hub-${tela}-equipe--com-contato&viewMode=story`)
			const tabela = page.locator('.dwhub-tabela')
			await expect(tabela).toBeVisible()
			await page.evaluate(() => document.fonts.ready)
			const linha = tabela.getByRole('row').filter({ hasText: 'Marina Souza' })
			await expect(linha.getByRole('link', { name: /WhatsApp/ })).toHaveCount(1)
			// O Playwright consegue rolar overflow:hidden para clicar; uma pessoa não consegue.
			// Por isso a régua verifica o recorte antes de deixar o clique fazer rolagem automática.
			expect(
				await tabela.evaluate(el => {
					for (let pai = el.parentElement; pai; pai = pai.parentElement) {
						if (getComputedStyle(pai).overflowX === 'hidden' && pai.scrollWidth > pai.clientWidth + 1)
							return false
					}
					return true
				}),
			).toBe(true)
			// o D03 tem três ações por linha desde a task 25
			for (const nome of tela === 'gerente-d03'
				? ['Redistribuir', 'Trocar papel', 'Desativar']
				: ['Redistribuir', 'Desativar']) {
				const botao = linha.getByRole('button', { name: nome, exact: true })
				await botao.click({ trial: true, timeout: 3_000 })
				// Visível no DOM não basta: o centro não pode estar atrás do overflow:hidden do painel.
				expect(
					await botao.evaluate(el => {
						const caixa = el.getBoundingClientRect()
						return el.contains(
							document.elementFromPoint(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2),
						)
					}),
				).toBe(true)
			}
			if (largura <= 900) {
				expect(await tabela.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
				await expect(linha).toHaveCSS('flex-direction', 'column')
			}
		})
	}
	for (const variante of ['padrao', 'com-contato']) {
		test(`${tela} ${variante} a 1024 px: a tabela rola pelo teclado e não espreme o nome`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: 1024, height: 900 })
			await page.goto(`/iframe.html?id=hub-${tela}-equipe--${variante}&viewMode=story`)
			const regiao = page.getByRole('region', { name: 'Pessoas da equipe' })
			await expect(regiao).toBeVisible()
			const nome = regiao.getByRole('row').filter({ hasText: 'Marina Souza' }).locator('[data-titulo]')
			expect(await nome.evaluate(el => el.clientWidth)).toBeGreaterThanOrEqual(180)
			await regiao.focus()
			await page.keyboard.press('ArrowRight')
			await expect.poll(() => regiao.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
			await expect(regiao).toBeFocused()
		})
	}
}
