import { expect, test } from '@playwright/test'
import { mockLoginComErro, mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Tela 01 — Login. Task 14 (docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md).
 */

test.describe('Tela 01 · Login', () => {
	test('renderiza título, campos e ações', async ({ page }) => {
		await page.goto('/dwhub/login')

		await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible()
		await expect(page.getByLabel('E-mail')).toBeVisible()
		await expect(page.getByLabel('Senha')).toBeVisible()
		await expect(page.getByRole('button', { name: /^Entrar$/ })).toBeVisible()
		await expect(page.getByText('Esqueci minha senha')).toBeVisible()
		await expect(
			page.getByText('Não tem acesso? Peça um convite ao Gerente da sua imobiliária.'),
		).toBeVisible()
	})

	test('valida formato de e-mail no client, sem chamar rede', async ({ page }) => {
		let chamouRede = false
		await page.route('**/auth/v1/**', async route => {
			chamouRede = true
			await route.abort()
		})

		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('nao-e-um-email')
		await page.getByLabel('Senha').fill('qualquer-senha')
		await page.getByRole('button', { name: /^Entrar$/ }).click()

		await expect(page.locator('.dwhub-login-erro')).toContainText('Informe um e-mail válido.')
		expect(chamouRede).toBe(false)
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})

	test('mostra erro traduzido para credenciais inválidas', async ({ page }) => {
		await mockLoginComErro(page, { status: 400, errorCode: 'invalid_credentials' })

		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-errada')
		await page.getByRole('button', { name: /^Entrar$/ }).click()

		await expect(page.locator('.dwhub-login-erro')).toContainText('E-mail ou senha incorretos.')
	})

	test('mostra erro traduzido para rate limit (429)', async ({ page }) => {
		await mockLoginComErro(page, { status: 429, errorCode: 'over_request_rate_limit' })

		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('qualquer-senha')
		await page.getByRole('button', { name: /^Entrar$/ }).click()

		await expect(page.locator('.dwhub-login-erro')).toContainText('Muitas tentativas. Aguarde alguns minutos')
	})

	test('login sem 2FA cadastrado vai à ativação, com a sessão mantida', { tag: '@2fa' }, async ({ page }) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: false })

		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()

		await expect(page).toHaveURL(/\/dwhub\/ativar-duas-etapas/)
		await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible()
		await expect(page.getByText('Sua conta ainda não concluiu a verificação em duas etapas.')).toHaveCount(0)
		// sem signOut: a sessão aal1 fica gravada para o enroll
		expect(
			await page.evaluate(() =>
				Object.keys(localStorage).some(k => k.startsWith('sb-') && k.includes('auth-token')),
			),
		).toBe(true)
	})

	test('login com 2FA ativo vai para a tela de verificação em duas etapas', { tag: '@2fa' }, async ({
		page,
	}) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: true })

		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()

		await expect(page).toHaveURL(/\/dwhub\/duas-etapas/)
		await expect(page.getByRole('heading', { name: 'Confirme que é você' })).toBeVisible()
	})

	test('link "Esqueci minha senha" navega para a recuperação de senha', async ({ page }) => {
		await page.goto('/dwhub/login')
		await page.getByText('Esqueci minha senha').click()
		await expect(page).toHaveURL(/\/dwhub\/recuperar-senha/)
	})
})
