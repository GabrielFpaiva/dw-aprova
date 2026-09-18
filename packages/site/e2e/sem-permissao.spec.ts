import { expect, test } from '@playwright/test'

/**
 * Tela 05 — Sem permissão. Task 14.
 *
 * A tela só termina de renderizar (papel, aviso de auditoria, botões) depois de buscar
 * `GET /equipe/me` com o token da sessão Supabase — sem sessão nenhuma, `buscarPerfil()`
 * lança antes mesmo de montar o fetch ("sessão ausente") e a página redireciona sozinha para
 * `/dwhub/login`, sem nunca chegar a mostrar o cartão de aviso. Reproduzir o caminho feliz
 * exigiria forjar uma sessão Supabase no `localStorage` — o mesmo risco documentado em
 * `guard.spec.ts` e `recuperar-senha.spec.ts`, então fica de fora aqui também. O que É
 * determinístico e testado: o próprio fallback de segurança da tela.
 */

test.describe('Tela 05 · Sem permissão', () => {
	test('sem sessão, redireciona para o login em vez de mostrar dado de perfil', async ({ page }) => {
		await page.goto('/dwhub/sem-permissao?pagina=Clientes&exigido=ADMIN_GERAL')
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})
})
