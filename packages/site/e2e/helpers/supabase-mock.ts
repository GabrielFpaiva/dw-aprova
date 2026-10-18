import type { Page } from '@playwright/test'

/**
 * Helpers para interceptar as chamadas HTTP que o `@supabase/supabase-js` faz contra
 * `NEXT_PUBLIC_SUPABASE_URL` (fixado em `playwright.config.ts` para um domínio inexistente,
 * `https://fake-project.supabase.co`) com `page.route()`.
 *
 * Isso é reconhecer que, apesar de a task descrever o SDK do Supabase como "não uma chamada
 * HTTP simples de interceptar por URL fixa", ele é exatamente isso por baixo — todo método
 * relevante aqui (`signInWithPassword`, etc.) faz um `fetch` comum contra
 * `${NEXT_PUBLIC_SUPABASE_URL}/auth/v1/...`, sem WebSocket nem SSE. `page.route()` intercepta
 * por padrão de URL, não pela biblioteca que originou a chamada, então funciona igual a
 * interceptar a nossa própria API.
 *
 * O que ESTE módulo evita, de propósito, é forjar o JWT assinado de verdade ou o formato
 * exato que o Supabase grava no `localStorage` do browser (`sb-<project-ref>-auth-token`) —
 * isso sim é frágil (depende de detalhe de implementação do SDK que pode mudar entre
 * versões). Em vez disso, os testes que precisam de uma sessão autenticada mockam a
 * REQUISIÇÃO de rede (`POST .../auth/v1/token?grant_type=password`) e deixam o próprio SDK
 * decidir o que gravar — o cliente real do Supabase processa a resposta e persiste a sessão
 * sozinho, exatamente como faria com um backend de verdade. O JWT devolvido não tem
 * assinatura válida (o cliente nunca verifica a assinatura, só decodifica o payload), mas o
 * formato (header.payload.signature, base64url) é o mesmo.
 */

function base64Url(valor: object): string {
	return Buffer.from(JSON.stringify(valor)).toString('base64url')
}

/** JWT com payload plausível (`aal`, `sub`, `exp`) — assinatura falsa, nunca verificada pelo SDK. */
function jwtFalso(aal: 'aal1' | 'aal2'): string {
	const header = base64Url({ alg: 'HS256', typ: 'JWT' })
	const payload = base64Url({
		sub: 'e2e-usuario-fake',
		aal,
		amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }],
		exp: Math.floor(Date.now() / 1000) + 3600,
	})
	return `${header}.${payload}.assinatura-nao-verificada-pelo-sdk`
}

type Fator = { id: string; status: 'verified' | 'unverified'; factor_type: 'totp' }

function usuarioFalso(fatores: Fator[]) {
	return {
		id: 'e2e-usuario-fake',
		aud: 'authenticated',
		email: 'e2e@dwaprova.com.br',
		factors: fatores,
	}
}

/**
 * Intercepta `POST .../auth/v1/token?grant_type=password` (chamado por `entrar()`,
 * `lib/auth/login.ts`) com uma sessão de sucesso. `comFatorMfaVerificado` decide se a conta
 * simulada já tem 2FA ativo — controla o `rumo` que `entrar()` resolve com o 2FA exigido
 * (`duas-etapas` com fator, `ativar-duas-etapas` sem; com a flag desligada, sempre `liberado`),
 * o mesmo cálculo de `GoTrueClient._getAuthenticatorAssuranceLevel` (local, sem chamada de rede extra: lê o
 * `aal` do JWT e os `factors` já presentes no corpo da própria resposta de login).
 */
export async function mockLoginComSucesso(
	page: Page,
	{ comFatorMfaVerificado }: { comFatorMfaVerificado: boolean },
) {
	const fatores: Fator[] = comFatorMfaVerificado
		? [{ id: 'fator-totp-e2e', status: 'verified', factor_type: 'totp' }]
		: []

	// Regex, não glob: o glob do Playwright só casa o fim da URL literalmente depois de
	// `**`, e a URL real tem `?grant_type=password` no meio — sem wildcard depois, um glob
	// como '**/auth/v1/token?grant_type=password' só bate por acidente (o `?` do glob é
	// "qualquer 1 caractere", que aceita o `?` literal, mas não cobre variação nenhuma).
	await page.route(/\/auth\/v1\/token\?grant_type=password/, async route => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				access_token: jwtFalso('aal1'),
				token_type: 'bearer',
				expires_in: 3600,
				refresh_token: 'refresh-token-fake-e2e',
				user: usuarioFalso(fatores),
			}),
		})
	})
}

/** Intercepta o login com um erro do Supabase (`error_code`/`msg`, o formato que `handleError` espera). */
export async function mockLoginComErro(
	page: Page,
	{ status, errorCode }: { status: number; errorCode: string },
) {
	await page.route(/\/auth\/v1\/token\?grant_type=password/, async route => {
		await route.fulfill({
			status,
			contentType: 'application/json',
			body: JSON.stringify({ error_code: errorCode, msg: 'erro simulado pelo teste e2e' }),
		})
	})
}

/**
 * Intercepta `POST .../auth/v1/recover` (`solicitarRecuperacaoDeSenha`,
 * lib/auth/recuperacao-senha.ts). A chamada real inclui `?redirect_to=...` na URL — regex
 * pelo mesmo motivo do login acima.
 */
export async function mockRecuperacaoSenha(page: Page, resultado: { status: number; errorCode?: string }) {
	await page.route(/\/auth\/v1\/recover(\?|$)/, async route => {
		await route.fulfill({
			status: resultado.status,
			contentType: 'application/json',
			body: resultado.errorCode
				? JSON.stringify({ error_code: resultado.errorCode, msg: 'erro simulado pelo teste e2e' })
				: JSON.stringify({}),
		})
	})
}

/**
 * Intercepta as duas chamadas de rede que faltam para a tela 02 abrir um desafio de MFA de
 * verdade DEPOIS de um login já mockado com `mockLoginComSucesso({ comFatorMfaVerificado:
 * true })`: `GET .../auth/v1/user` (via `listFactors()` → `getUser()`, que só acontece
 * porque já existe sessão) e `POST .../auth/v1/factors/:id/challenge`. Sem sessão nenhuma,
 * `getUser()` nunca chega a fazer essa chamada (ver nota no topo de `duas-etapas.spec.ts`) —
 * por isso este helper só faz sentido combinado com um login mockado antes.
 */
export async function mockDesafioMfaDisponivel(page: Page, { factorId }: { factorId: string }) {
	await page.route(/\/auth\/v1\/user(\?|$)/, async route => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify(usuarioFalso([{ id: factorId, status: 'verified', factor_type: 'totp' }])),
		})
	})

	await page.route(new RegExp(`/auth/v1/factors/${factorId}/challenge`), async route => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				id: 'desafio-e2e',
				type: 'totp',
				expires_at: Math.floor(Date.now() / 1000) + 300,
			}),
		})
	})
}

/**
 * Intercepta o enroll de um fator novo numa sessão já aberta por `mockLoginComSucesso({
 * comFatorMfaVerificado: false })`: `GET .../auth/v1/user` (o `listFactors()` que limpa fatores
 * órfãos), `POST .../auth/v1/factors` (enroll), `.../factors/:id/challenge` e `.../factors/:id/verify`
 * (`challengeAndVerify`). O verify devolve a sessão `aal2` com o fator verificado, que o próprio SDK
 * grava. `codigoCerto` é o único código aceito; outro volta `mfa_verification_failed` (400).
 * Devolve o que a tela chamou, para o teste conferir.
 */
export async function mockEnrollDeFatorMfa(
	page: Page,
	{ factorId, codigoCerto }: { factorId: string; codigoCerto: string },
) {
	const chamadas = { enroll: 0, verify: 0 }
	let verificado = false
	const fator = (status: Fator['status']): Fator => ({ id: factorId, status, factor_type: 'totp' })

	await page.route(/\/auth\/v1\/user(\?|$)/, async route => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify(usuarioFalso(verificado ? [fator('verified')] : [])),
		})
	})

	await page.route(/\/auth\/v1\/factors(\?|$)/, async route => {
		chamadas.enroll++
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				id: factorId,
				type: 'totp',
				totp: {
					qr_code:
						'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="black"/></svg>',
					secret: 'SEGREDOE2E',
					uri: 'otpauth://totp/DW:e2e?secret=SEGREDOE2E',
				},
			}),
		})
	})

	await page.route(new RegExp(`/auth/v1/factors/${factorId}/challenge`), async route => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				id: 'desafio-e2e',
				type: 'totp',
				expires_at: Math.floor(Date.now() / 1000) + 300,
			}),
		})
	})

	await page.route(new RegExp(`/auth/v1/factors/${factorId}/verify`), async route => {
		chamadas.verify++
		const { code } = route.request().postDataJSON() as { code: string }
		if (code !== codigoCerto) {
			await route.fulfill({
				status: 400,
				contentType: 'application/json',
				body: JSON.stringify({ error_code: 'mfa_verification_failed', msg: 'codigo incorreto (e2e)' }),
			})
			return
		}
		verificado = true
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				access_token: jwtFalso('aal2'),
				token_type: 'bearer',
				expires_in: 3600,
				refresh_token: 'refresh-token-aal2-e2e',
				user: usuarioFalso([fator('verified')]),
			}),
		})
	})

	return chamadas
}
