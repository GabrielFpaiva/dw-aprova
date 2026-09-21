import { expect, test } from '@playwright/test'

/**
 * Guard de rota do route group `(protegido)` (`app/dwhub/(protegido)/layout.tsx`). Task 14.
 *
 * Cenário coberto: nenhuma sessão no `localStorage` — fácil de simular (contexto novo do
 * Playwright já começa sem nada) e determinístico, sem chamada de rede (`getSession()` só lê
 * o storage local).
 *
 * Cenários NÃO cobertos, de propósito: sessão com MFA pendente (`aal1`→`aal2`) e sessão
 * completa (`aal2`) exigiriam gravar no `localStorage`, antes do app montar, exatamente o
 * formato que o `@supabase/supabase-js` usa para persistir sessão
 * (`sb-<project-ref>-auth-token`, hoje um JSON do objeto `Session` inteiro) — um detalhe de
 * implementação do SDK, não documentado como contrato público, que pode mudar entre versões
 * sem aviso. É exatamente o risco que a task pediu para avaliar e, se optar por não seguir,
 * documentar — optei por não seguir. `login.spec.ts` cobre o caminho de uma sessão válida
 * por uma via mais estável: mockando a RESPOSTA de rede do login e deixando o próprio SDK
 * decidir o formato de persistência.
 */

test.describe('Guard de rota — /dwhub protegido', () => {
	test('sem sessão nenhuma, redireciona para /dwhub/login', async ({ page }) => {
		await page.goto('/dwhub')
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})
})
