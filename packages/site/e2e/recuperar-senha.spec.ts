import { expect, test } from '@playwright/test'
import { mockLoginComSucesso, mockRecuperacaoSenha } from './helpers/supabase-mock'

/**
 * Tela 03 — Recuperar senha. Task 14.
 *
 * A etapa "nova-senha" só aparece quando `auth.getSession()` já devolve uma sessão de
 * recuperação — o Supabase cria essa sessão sozinho ao abrir o link do e-mail, antes do
 * React montar. Forjar isso implicaria escrever no `localStorage` exatamente o formato
 * interno que o `@supabase/supabase-js` usa (`sb-<project-ref>-auth-token`) — o mesmo risco
 * que a task pediu para documentar e pular no caso do guard de rota (`guard.spec.ts`). Por
 * isso esta suíte cobre só a etapa "pedir-link" (sempre o estado inicial, sem sessão) e
 * "link-enviado"; a validação de "senhas não conferem" do formulário de nova senha é testada
 * em `convite.spec.ts`, que tem o mesmo par de campos sem depender de sessão nenhuma.
 */

test.describe('Tela 03 · Recuperar senha', () => {
	test('renderiza o formulário de pedir link', async ({ page }) => {
		await page.goto('/dwhub/recuperar-senha')

		await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible()
		await expect(page.getByLabel('E-mail')).toBeVisible()
		await expect(page.getByRole('button', { name: /Enviar link de recuperação/ })).toBeVisible()
	})

	test('envia o link e mostra a confirmação com o e-mail digitado', async ({ page }) => {
		await mockRecuperacaoSenha(page, { status: 200 })

		await page.goto('/dwhub/recuperar-senha')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByRole('button', { name: /Enviar link de recuperação/ }).click()

		await expect(page.getByRole('heading', { name: 'Verifique seu e-mail' })).toBeVisible()
		await expect(page.getByText('marina.souza@dwaprova.com.br')).toBeVisible()
		await expect(page.getByRole('button', { name: /Reenviar link/ })).toBeVisible()
	})

	test('erro do Supabase ao pedir o link mantém a tela e mostra aviso', async ({ page }) => {
		await mockRecuperacaoSenha(page, { status: 429, errorCode: 'over_email_send_rate_limit' })

		await page.goto('/dwhub/recuperar-senha')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByRole('button', { name: /Enviar link de recuperação/ }).click()

		await expect(
			page.getByText('Muitas tentativas. Aguarde alguns minutos antes de tentar de novo.'),
		).toBeVisible()
		await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible()
	})

	test('"Voltar para o login" navega para a tela de login', async ({ page }) => {
		await page.goto('/dwhub/recuperar-senha')
		await page.getByRole('button', { name: 'Voltar para o login' }).click()
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})

	/**
	 * A checagem certa de "cheguei pelo link" é o evento `PASSWORD_RECOVERY` do
	 * `onAuthStateChange`, não `getSession()` genérico — uma sessão comum (máquina
	 * compartilhada, aba esquecida logada) não pode abrir a tela de trocar a própria senha
	 * sem confirmar a atual, só por a pessoa abrir esta URL direto.
	 */
	test('sessão comum (sem vir do link) não pula para definir nova senha', async ({ page }) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: true })
		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()

		await page.goto('/dwhub/recuperar-senha')

		await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible()
		await expect(page.getByRole('heading', { name: 'Definir nova senha' })).not.toBeVisible()
	})
})
