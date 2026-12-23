import { type Browser, expect, type Page } from '@playwright/test'
import { EMPREENDIMENTO, SENHA } from '../percurso/comum'

/** Os passos que os testes contra a API de verdade repetem. */

export async function entrar(browser: Browser, email: string, senha = SENHA): Promise<Page> {
	const page = await (
		await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
	).newPage()
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill(email)
	await page.getByLabel('Senha').fill(senha)
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await page.waitForURL(u => !u.pathname.startsWith('/dwhub/login'), { timeout: 30_000 })
	return page
}

/** A data de daqui a `dias` dias, em DD/MM/AAAA no fuso da DW (UTC−3). */
export function dataEm(dias: number): string {
	const d = new Date(Date.now() + dias * 86_400_000)
	return new Intl.DateTimeFormat('pt-BR', {
		timeZone: 'America/Fortaleza',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
	}).format(d)
}

export async function cadastrarCliente(
	page: Page,
	c: { nome: string; cpf: string; telefone: string },
): Promise<string> {
	await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
	await page.getByRole('button', { name: 'Novo cliente' }).click()
	await page.getByRole('textbox', { name: 'Nome completo' }).fill(c.nome)
	await page.getByRole('textbox', { name: 'CPF', exact: true }).fill(c.cpf)
	await page.getByRole('textbox', { name: 'Telefone' }).fill(c.telefone)
	await page.getByRole('textbox', { name: 'E-mail' }).fill(`${c.cpf}@exemplo.com.br`)
	await page.getByRole('combobox', { name: 'Estado civil' }).selectOption({ label: 'Solteiro(a)' })
	await page.getByRole('combobox', { name: 'É o primeiro imóvel do cliente?' }).selectOption({ label: 'Sim' })
	await page.getByRole('button', { name: 'Criar cliente' }).click()
	await expect(page.getByRole('heading', { level: 1, name: c.nome })).toBeVisible()
	return page.url()
}

export async function registrarInteresse(page: Page): Promise<void> {
	await page
		.getByRole('region', { name: 'Imóvel de interesse' })
		.getByRole('button', { name: 'Registrar interesse' })
		.click()
	const cartao = page.getByRole('article', { name: EMPREENDIMENTO })
	await cartao.getByLabel('Preferência de andar').selectOption('TERREO')
	await cartao.getByRole('button', { name: 'Registrar interesse' }).click()
	await expect(page.getByRole('tab', { name: 'Interesses 1' })).toBeVisible()
}
