import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 124: as Configurações da gerente são a engrenagem da navbar, ao lado do sino. Na gaveta (celular), o toque nela
 * fecha a gaveta como o do sino, também na própria tela das Configurações, onde a rota não muda e a navbar não remonta;
 * ali o foco vai ao botão da gaveta, porque a engrenagem some da barra fechada.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown) {
	return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) })
}

async function entrarComoGerente(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'g1', nome: 'Ana Lima', papel: 'GERENTE' }))
	await page.route(/\/hub\/dono\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(`${API}/regras-operacionais`, route =>
		json(route, {
			prazos: {
				leadSemContatoDias: 2,
				processoParadoDias: 10,
				clienteSemContatoDias: 7,
				acessoAposFimDias: 30,
			},
			limiteDeArquivoMb: 10,
			tetoDeArquivoMb: 50,
			fixos: { prazoExigenciaDias: 5 },
			distribuicao: {
				correspondenteAutomatico: true,
				corretorTrocaCorrespondente: false,
				leadSemCodigoNaFila: true,
				corretorLiberaLead: true,
			},
			atualizadaEm: null,
			atualizadaPor: null,
			comissaoPercentual: null,
		}),
	)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
}

test.use({ viewport: { width: 390, height: 844 } })

test('na gaveta, a engrenagem leva às Configurações e fecha a gaveta, também na própria tela', async ({
	page,
}) => {
	await entrarComoGerente(page)
	const navbar = page.getByRole('navigation', { name: 'Hub' })
	const botao = navbar.getByRole('button', { name: /menu$/ })

	await botao.click()
	await navbar.getByRole('link', { name: 'Configurações' }).click()
	await expect(page).toHaveURL(/\/dwhub\/regras$/)
	await expect(botao).toHaveAttribute('aria-expanded', 'false')

	// já nas Configurações, a rota não muda: quem fecha é o toque
	await botao.click()
	await expect(botao).toHaveAttribute('aria-expanded', 'true')
	await navbar.getByRole('link', { name: 'Configurações' }).click()
	await expect(botao).toHaveAttribute('aria-expanded', 'false')
	await expect(page.locator('.dwhub-navbar[data-gaveta-aberta]')).toHaveCount(0)
	// a engrenagem some com a gaveta fechada: o foco não fica nela, vai ao botão da gaveta, como no toque no fundo
	await expect(botao).toBeFocused()
})

test('com a barra inteira, o Enter na engrenagem da própria tela deixa o foco nela', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await entrarComoGerente(page)
	const engrenagem = page
		.getByRole('navigation', { name: 'Hub' })
		.getByRole('link', { name: 'Configurações' })
	await engrenagem.click()
	await expect(page).toHaveURL(/\/dwhub\/regras$/)
	await engrenagem.focus()
	await page.keyboard.press('Enter')
	await expect(engrenagem).toBeFocused()
})
