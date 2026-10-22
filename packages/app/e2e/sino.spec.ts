import { expect, type Page, test } from '@playwright/test'
import { COMPRA } from '../../api/scripts/app-e2e/dados'
import { ateOCodigo, codigoMandadoPara, digitarCodigo } from './apoio'

/**
 * O sino do Explorar (task 112) no navegador. O e2e não tem Firebase: os avisos entram pela caixa guardada no aparelho
 * (`dw.avisos`), do jeito que ficam depois de chegar por push. O balanço do sino na chegada é das rotas montadas
 * (`montadas.test.tsx`), que entregam o aviso com a tela aberta.
 */
async function entrar(page: Page, cliente: { cpf: string; email: string }) {
	const marcador = await ateOCodigo(page, cliente.cpf, cliente.email)
	await digitarCodigo(page, await codigoMandadoPara(cliente.email, marcador))
	await page.waitForURL(u => !u.pathname.endsWith('/codigo'))
	await page.goto('/explorar')
}

/** Dois avisos de visita, um novo e um lido, guardados no aparelho; a página recarrega para a caixa os ler. */
async function guardarAvisos(page: Page) {
	const agora = Date.now()
	await page.evaluate(
		avisos => localStorage.setItem('dw.avisos', JSON.stringify(avisos)),
		[
			{
				id: 'v1|LEMBRETE_24H|Sua visita é amanhã|Amanhã, 23/10, 10:00. Até lá!',
				titulo: 'Sua visita é amanhã',
				corpo: 'Amanhã, 23/10, 10:00. Até lá!',
				tipo: 'LEMBRETE_24H',
				chegouEm: agora - 2 * 3_600_000,
				lido: false,
			},
			{
				id: 'v1|CONFIRMACAO|Visita marcada|Sua visita ficou para 23/10, 10:00.',
				titulo: 'Visita marcada',
				corpo: 'Sua visita ficou para 23/10, 10:00.',
				tipo: 'CONFIRMACAO',
				chegouEm: agora - 3 * 3_600_000,
				lido: false,
			},
		],
	)
	await page.reload()
}

const sino = (page: Page) => page.locator('button[aria-controls="painel-de-notificacoes"]')
const painel = (page: Page) => page.locator('#painel-de-notificacoes')

test('os avisos do aparelho: o número no sino, o painel, e fechado pelo Esc fica tudo lido, também ao recarregar', async ({
	page,
}) => {
	await entrar(page, COMPRA.interesse)
	await expect(sino(page)).toHaveAccessibleName('Notificações')
	await guardarAvisos(page)
	await expect(sino(page)).toHaveAccessibleName('2 notificações novas')
	await expect(sino(page)).toHaveAttribute('aria-expanded', 'false')

	await sino(page).click()
	await expect(painel(page)).toBeVisible()
	await expect(painel(page).getByRole('heading', { name: 'Notificações' })).toBeVisible()
	await expect(painel(page).getByRole('button', { name: /^Nova: Sua visita é amanhã/ })).toBeVisible()
	await expect(painel(page).getByText('há 2 horas')).toBeVisible()
	await expect(sino(page)).toHaveAttribute('aria-expanded', 'true')

	await page.keyboard.press('Escape')
	await expect(painel(page)).toHaveCount(0)
	await expect(sino(page)).toBeFocused()
	await expect(sino(page)).toHaveAccessibleName('Notificações')
	await page.reload()
	await expect(sino(page)).toHaveAccessibleName('Notificações')
})

test('sem aviso, o painel diz que não há; o toque fora fecha; tocar num aviso leva à Minha compra', async ({
	page,
}) => {
	await entrar(page, COMPRA.negociacao)
	await sino(page).click()
	await expect(painel(page).getByText('Nenhuma notificação por enquanto.')).toBeVisible()
	// o canto da saudação, fora do painel (que cobre a busca e o começo da lista)
	await page.getByRole('heading', { level: 1 }).click({ position: { x: 4, y: 4 } })
	await expect(painel(page)).toHaveCount(0)

	await guardarAvisos(page)
	await sino(page).click()
	await painel(page)
		.getByRole('button', { name: /Visita marcada/ })
		.click()
	await expect(page).toHaveURL(/\/minha-compra$/)
	await page.getByRole('link', { name: 'Explorar' }).click()
	await expect(sino(page)).toHaveAccessibleName('Notificações')
})

test('o "Sair" esvazia o sino: os avisos eram de quem saiu', async ({ page }) => {
	await entrar(page, COMPRA.sair)
	await guardarAvisos(page)
	await expect(sino(page)).toHaveAccessibleName('2 notificações novas')
	await page.getByRole('link', { name: 'Perfil' }).click()
	await page.getByRole('button', { name: 'Sair' }).click()
	await page.waitForURL(u => u.pathname === '/abertura')
	expect(await page.evaluate(() => localStorage.getItem('dw.avisos'))).toBeNull()
})
