import { expect, type Page, test } from '@playwright/test'
import { mockDesafioMfaDisponivel, mockEnrollDeFatorMfa, mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Tela 02 — Verificação em duas etapas (MFA/TOTP). Task 14.
 *
 * Sem sessão nenhuma no browser, `enviarCodigoMfa()` falha imediatamente e localmente (o
 * SDK do Supabase nunca chega a fazer uma chamada de rede: `listFactors()` chama
 * `getUser()`, que devolve `AuthSessionMissingError` só de checar que não há sessão local —
 * ver `GoTrueClient._getUser`). Isso deixa a tela sempre no estado "código inválido/fator
 * não encontrado" de forma determinística, sem mock de rede — ótimo para testar a mecânica
 * das 6 caixas de dígito (foco automático, paste, backspace), que não depende do resultado
 * da chamada. É o que o primeiro `describe` abaixo cobre.
 *
 * O segundo `describe` cobre o que só existe com um desafio de verdade aberto (botão habilita
 * com os 6 dígitos, reenvio mostra contagem regressiva): faz um login mockado (mesma técnica
 * de `login.spec.ts`) para chegar aqui com uma sessão real, e mocka as duas chamadas que só
 * acontecem havendo sessão (`GET .../auth/v1/user` via `listFactors()`, e
 * `POST .../auth/v1/factors/:id/challenge`). Confirmar o código
 * (`POST .../auth/v1/factors/:id/verify`) fica de fora — mais um endpoint na cadeia, sem
 * ganho proporcional para esta task.
 */

test.describe('Tela 02 · Duas etapas', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/dwhub/duas-etapas')
		// Espera o estado inicial (sem fator MFA encontrado, sem sessão) resolver.
		await expect(page.locator('.dwhub-mfa-erro')).toBeVisible()
	})

	test('renderiza título, 6 caixas de dígito e ações', async ({ page }) => {
		await expect(page.getByRole('heading', { name: 'Confirme que é você' })).toBeVisible()
		await expect(page.locator('.dwhub-mfa-digito')).toHaveCount(6)
		await expect(page.getByRole('button', { name: /Confirmar e entrar/ })).toBeVisible()
		await expect(page.getByRole('button', { name: /Usar um código de recuperação/ })).toBeDisabled()
	})

	test('digitar avança o foco automaticamente para a próxima caixa', async ({ page }) => {
		const caixas = page.locator('.dwhub-mfa-digito')

		await caixas.nth(0).pressSequentially('1')
		await expect(caixas.nth(1)).toBeFocused()

		await caixas.nth(1).pressSequentially('2')
		await expect(caixas.nth(2)).toBeFocused()

		await expect(caixas.nth(0)).toHaveValue('1')
		await expect(caixas.nth(1)).toHaveValue('2')
	})

	test('backspace em caixa vazia volta o foco e limpa a caixa anterior', async ({ page }) => {
		const caixas = page.locator('.dwhub-mfa-digito')

		await caixas.nth(0).pressSequentially('1')
		await caixas.nth(1).pressSequentially('2')
		// Foco está na caixa 2 (índice 2), vazia — backspace deve voltar para a caixa 1 e limpá-la.
		await caixas.nth(2).press('Backspace')

		await expect(caixas.nth(1)).toBeFocused()
		await expect(caixas.nth(1)).toHaveValue('')
	})

	test('colar 6 dígitos preenche todas as caixas', async ({ page }) => {
		const caixas = page.locator('.dwhub-mfa-digito')
		await caixas.nth(0).focus()

		await page.evaluate(() => {
			const input = document.querySelectorAll<HTMLInputElement>('.dwhub-mfa-digito')[0]
			const evento = new ClipboardEvent('paste', { clipboardData: new DataTransfer(), bubbles: true })
			evento.clipboardData?.setData('text', '654321')
			input.dispatchEvent(evento)
		})

		for (const [indice, digito] of ['6', '5', '4', '3', '2', '1'].entries()) {
			await expect(caixas.nth(indice)).toHaveValue(digito)
		}
	})

	test('botão "Confirmar e entrar" fica desabilitado enquanto faltar dígito', async ({ page }) => {
		const caixas = page.locator('.dwhub-mfa-digito')
		const botao = page.getByRole('button', { name: /Confirmar e entrar/ })

		await expect(botao).toBeDisabled()

		for (let i = 0; i < 5; i++) {
			await caixas.nth(i).pressSequentially(String(i + 1))
			await expect(botao).toBeDisabled()
		}

		// Os 6 dígitos preenchidos são necessários, mas não suficientes: sem sessão/desafio
		// nenhum aberto, o botão continua desabilitado por `!desafio` — o caso "habilita de
		// verdade" está no describe de baixo, com uma sessão mockada.
		await caixas.nth(5).pressSequentially('6')
		await expect(botao).toBeDisabled()
	})
})

test.describe('Tela 02 · Duas etapas — com desafio de MFA aberto (login mockado)', { tag: '@2fa' }, () => {
	test.beforeEach(async ({ page }) => {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: true })
		await mockDesafioMfaDisponivel(page, { factorId: 'fator-totp-e2e' })

		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()

		await expect(page).toHaveURL(/\/dwhub\/duas-etapas/)
		// Desafio aberto: as caixas de dígito destravam.
		await expect(page.locator('.dwhub-mfa-digito').first()).toBeEnabled()
	})

	test('botão "Confirmar e entrar" habilita com os 6 dígitos preenchidos', async ({ page }) => {
		const caixas = page.locator('.dwhub-mfa-digito')
		const botao = page.getByRole('button', { name: /Confirmar e entrar/ })

		for (let i = 0; i < 5; i++) {
			await caixas.nth(i).pressSequentially(String(i + 1))
		}
		await expect(botao).toBeDisabled()

		await caixas.nth(5).pressSequentially('6')
		await expect(botao).toBeEnabled()
	})

	test('desafio aberto com sucesso já mostra a contagem regressiva do reenvio, desabilitada', async ({
		page,
	}) => {
		// O desafio inicial (mount) já teve sucesso neste describe (`mockDesafioMfaDisponivel`),
		// então a contagem de 30s começa imediatamente — não precisa clicar em nada.
		await expect(page.getByRole('button', { name: /Reenviar código \(\d+s\)/ })).toBeDisabled()
	})
})

/**
 * Task 101-F — quem já tem conta e não tem fator ativa o fator (`/dwhub/ativar-duas-etapas`), com
 * `NEXT_PUBLIC_EXIGIR_2FA` ligado. Antes, essa sessão era encerrada com `MFA_NAO_CONFIGURADO`.
 */
test.describe('Ativar duas etapas — conta sem fator', { tag: '@2fa' }, () => {
	const CODIGO = '123456'
	const PERFIL = { id: 'admin-e2e', nome: 'Ana Lima', papel: 'GERENTE' }
	const VISAO_GERAL = {
		equipe: { corretoresAtivos: 0, correspondentesAtivos: 0, convitesPendentes: 0 },
		liberacoes: [],
		desistencias: [],
		pedidosDoTitular: [],
	}

	async function prepararHub(page: Page) {
		for (const [caminho, corpo] of [
			['**/equipe/me', PERFIL],
			['**/hub/dono/visao-geral', VISAO_GERAL],
		] as const) {
			await page.route(caminho, route =>
				route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) }),
			)
		}
	}

	async function entrarSemFator(page: Page, comFator = false) {
		await mockLoginComSucesso(page, { comFatorMfaVerificado: comFator })
		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('marina.souza@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()
	}

	async function digitar(page: Page, codigo: string) {
		await page.getByLabel('Código de 6 dígitos').click()
		await page.keyboard.type(codigo)
	}

	test('conta sem fator entra, ativa o fator e chega ao Hub sem convite', async ({ page }) => {
		const chamadas = await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await prepararHub(page)
		await entrarSemFator(page)

		await expect(page).toHaveURL(/\/dwhub\/ativar-duas-etapas/)
		await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()
		expect(chamadas.enroll).toBe(1)

		await digitar(page, CODIGO)
		await page.getByRole('button', { name: 'Confirmar e ativar' }).click()

		await expect(page).toHaveURL(/\/dwhub$/)
		await expect(page.locator('.dwhub-estado')).toHaveCount(0)
	})

	test('código incorreto mostra a mensagem e fica na ativação', async ({ page }) => {
		await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await entrarSemFator(page)
		await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()

		await digitar(page, '000000')
		await page.getByRole('button', { name: 'Confirmar e ativar' }).click()

		await expect(page.getByText(/Código incorreto/)).toBeVisible()
		await expect(page).toHaveURL(/\/dwhub\/ativar-duas-etapas/)
	})

	test('duplo clique em "Confirmar e ativar" confirma uma vez só', async ({ page }) => {
		const chamadas = await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await prepararHub(page)
		await entrarSemFator(page)
		await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()

		await digitar(page, CODIGO)
		await page.getByRole('button', { name: 'Confirmar e ativar' }).dblclick()

		await expect(page).toHaveURL(/\/dwhub$/)
		expect(chamadas.verify).toBe(1)
	})

	test('abrir uma rota protegida direto, com sessão sem fator, leva à ativação com o destino', async ({
		page,
	}) => {
		await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await entrarSemFator(page)
		await expect(page).toHaveURL(/\/dwhub\/ativar-duas-etapas/)

		await page.goto('/dwhub/imoveis')

		await expect(page).toHaveURL(/\/dwhub\/ativar-duas-etapas\?destino=%2Fdwhub%2Fimoveis/)
		await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible()
	})

	test('depois de ativar, segue ao destino que veio na URL', async ({ page }) => {
		await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await prepararHub(page)
		await entrarSemFator(page)
		await page.goto('/dwhub/imoveis')
		await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()

		await digitar(page, CODIGO)
		await page.getByRole('button', { name: 'Confirmar e ativar' }).click()

		await expect(page).toHaveURL(/\/dwhub\/imoveis/)
	})

	test('?destino=/dwhub/ativar-duas-etapas não prende quem já ativou o fator', async ({ page }) => {
		await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await prepararHub(page)
		await entrarSemFator(page)
		await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()
		await digitar(page, CODIGO)
		await page.getByRole('button', { name: 'Confirmar e ativar' }).click()
		await expect(page).toHaveURL(/\/dwhub$/)

		await page.goto('/dwhub/ativar-duas-etapas?destino=/dwhub/ativar-duas-etapas')

		await expect(page).toHaveURL(/\/dwhub$/)
		await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toHaveCount(0)
	})

	test('quem já tem fator não abre a ativação: vai ao código, e o fluxo do código segue igual', async ({
		page,
	}) => {
		await mockDesafioMfaDisponivel(page, { factorId: 'fator-totp-e2e' })
		await entrarSemFator(page, true)
		await expect(page).toHaveURL(/\/dwhub\/duas-etapas/)
		await expect(page.locator('.dwhub-mfa-digito').first()).toBeEnabled()

		await page.goto('/dwhub/ativar-duas-etapas?destino=/dwhub/ativar-duas-etapas')

		await expect(page).toHaveURL(/\/dwhub\/duas-etapas/)
		await expect(page.getByRole('heading', { name: 'Confirme que é você' })).toBeVisible()
		await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toHaveCount(0)
	})

	test('a ativação mostra de quem é a conta e oferece sair', async ({ page }) => {
		await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await entrarSemFator(page)
		await expect(page).toHaveURL(/\/dwhub\/ativar-duas-etapas/)
		await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()

		await expect(page.getByText(/e2e@dwaprova\.com\.br/)).toBeVisible()
		await expect(page.getByRole('button', { name: /Sair/ })).toBeVisible()
	})

	test('"Não é você? Sair" encerra a sessão e o Hub volta a pedir login', async ({ page }) => {
		await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await page.route(/\/auth\/v1\/logout/, route => route.fulfill({ status: 204, body: '' }))
		await entrarSemFator(page)
		await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()

		await page.getByRole('button', { name: /Sair/ }).click()

		await expect(page).toHaveURL(/\/dwhub\/login/)
		expect(
			await page.evaluate(() =>
				Object.keys(localStorage).some(k => k.startsWith('sb-') && k.includes('auth-token')),
			),
		).toBe(false)

		await page.goto('/dwhub')
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})

	test('"Não é você? Sair" leva o destino da URL ao login', async ({ page }) => {
		await mockEnrollDeFatorMfa(page, { factorId: 'fator-novo-e2e', codigoCerto: CODIGO })
		await page.route(/\/auth\/v1\/logout/, route => route.fulfill({ status: 204, body: '' }))
		await entrarSemFator(page)
		await page.goto('/dwhub/imoveis')
		await expect(page).toHaveURL(/\/dwhub\/ativar-duas-etapas\?destino=%2Fdwhub%2Fimoveis/)
		await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()

		await page.getByRole('button', { name: /Sair/ }).click()

		await expect(page).toHaveURL(/\/dwhub\/login\?destino=%2Fdwhub%2Fimoveis/)
	})

	test('sem sessão, a ativação manda ao login', async ({ page }) => {
		await page.goto('/dwhub/ativar-duas-etapas')
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})
})
