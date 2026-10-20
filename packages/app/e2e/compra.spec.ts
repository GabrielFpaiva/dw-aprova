import { expect, type Page, test } from '@playwright/test'
import { COMPRA } from '../../api/scripts/app-e2e/dados'
import { ateOCodigo, codigoMandadoPara, digitarCodigo } from './apoio'
import { PORTAS } from './portas'

/** Do CPF à sessão aberta: o código certo, e a guarda leva para onde a jornada está. */
async function entrar(page: Page, cliente: { cpf: string; email: string }) {
	const marcador = await ateOCodigo(page, cliente.cpf, cliente.email)
	await digitarCodigo(page, await codigoMandadoPara(cliente.email, marcador))
	await page.waitForURL(u => !u.pathname.endsWith('/codigo'))
}

test('interesse sem negociação: a Minha compra mostra o interesse enviado', async ({ page }) => {
	await entrar(page, COMPRA.interesse)
	await page.goto('/minha-compra')
	await expect(page.getByText(/Interesse enviado em \d{2}\/\d{2}/)).toBeVisible()
	await expect(page.getByRole('heading', { name: 'Residencial Jardim Sul' })).toBeVisible()
	await expect(page.getByRole('link', { name: 'Minha compra' })).toHaveAttribute('aria-current', 'page')
})

test('com negociação: o corretor, a linha do tempo e o documento que falta', async ({ page }) => {
	await entrar(page, COMPRA.negociacao)
	await page.goto('/minha-compra')
	await expect(page.getByRole('link', { name: 'Falar com Corretor no WhatsApp' })).toHaveAttribute(
		'href',
		'https://wa.me/5583999124477',
	)
	await expect(page.getByText('Falta 1')).toBeVisible()
	await expect(page.getByText(/aprovad/i)).toHaveCount(0)
	// a troca de aba não empilha: o Perfil, e o Voltar do aparelho não volta à Minha compra
	await page.getByRole('link', { name: 'Perfil' }).click()
	await expect(page).toHaveURL(/\/perfil$/)
	await expect(page.getByText('***.852.741-**')).toBeVisible()
})

test('Sair: volta à abertura, e o refresh antigo não renova mais', async ({ page }) => {
	await entrar(page, COMPRA.sair)
	await page.goto('/perfil')
	await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
	const refresh = await page.evaluate(() => localStorage.getItem('dw.refresh'))
	expect(refresh).toBeTruthy()
	await page.getByRole('button', { name: 'Sair' }).click()
	await page.waitForURL(u => u.pathname === '/abertura')
	expect(await page.evaluate(() => localStorage.getItem('dw.refresh'))).toBeNull()
	const r = await fetch(`http://localhost:${PORTAS.api}/clientes/sessao/renovar`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ refreshToken: refresh }),
	})
	expect(r.status).toBe(401)
})

/**
 * A 20.1 de ponta a ponta: o documento que falta (o tipo que a API pede, nunca um fixo no teste: o extrato hoje, a
 * certidão depois da #297), enviado pelo app até o storage, fica em revisão, e a Minha compra relê.
 */
test('Meus documentos: o que falta vai pelo app e fica em revisão', async ({ page }) => {
	await entrar(page, COMPRA.envio)
	await page.goto('/minha-compra')
	await expect(page.getByText('Falta 1')).toBeVisible()
	await page.getByRole('button', { name: /Documentos/ }).click()
	await expect(page).toHaveURL(/\/minha-compra\/documentos$/)
	const cartao = page.getByRole('listitem').filter({ hasText: 'Falta enviar' }).first()
	const nome = (await cartao.locator('p').first().textContent()) ?? ''
	expect(nome).not.toBe('')
	await cartao.locator('input[type="file"]').setInputFiles({
		name: 'documento.pdf',
		mimeType: 'application/pdf',
		buffer: Buffer.from('%PDF-1.4\n%e2e\n'),
	})
	await expect(page.getByRole('listitem').filter({ hasText: nome })).toContainText('Em revisão')
	await page.getByRole('button', { name: 'Voltar' }).click()
	await expect(page).toHaveURL(/\/minha-compra$/)
	await expect(page.getByText('Em dia')).toBeVisible()
})
