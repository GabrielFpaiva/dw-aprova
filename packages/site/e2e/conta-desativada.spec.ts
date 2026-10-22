import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 106, frente C: a conta desativada pelo Gerente (403 `CONTA_DESATIVADA`) vai ao aviso
 * `/dwhub/conta-desativada`, e não ao login (C-C8, C-C12, C-C16).
 *
 * - O aviso confere por conta própria `GET /equipe/me`: reativada vai ao destino, sem sessão ao login, e a
 *   falha (500 ou rede) diz "Não foi possível conferir a sua conta agora.", com "Tentar de novo" e "Sair".
 * - Confirmada a conta desativada, a sessão local acaba ali (D-14), e o aviso mostra o e-mail guardado.
 * - O caminho ao aviso leva a tela de onde a pessoa saiu (`?destino=`), e a sessão perdida o leva ao login;
 *   o "Sair", de tela de entrada, também o leva (D-17, §4 #279) e sempre encerra a sessão.
 * - "Sair" e "Tentar de novo" passam pela mesma trava (§3).
 * - O login lê `/equipe/me` logo depois da senha, e o guard do Hub antes de um passo do 2FA: a conta
 *   desativada vai ao aviso antes do 2FA (D-15, `@2fa`).
 * - O aviso não recarrega sozinho: o 403 que ele mesmo recebe não o manda para ele de novo.
 * - O 401 (sessão revogada, perfil inexistente) continua indo ao login: `erros-e-vazio.spec.ts`.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`), com a resposta do `/equipe/me` mutável.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}
/** O e-mail que `mockLoginComSucesso` põe na sessão (`usuarioFalso`): o aviso o mostra. */
const EMAIL_DA_SESSAO = 'e2e@dwaprova.com.br'
const PERFIL_GERENTE = { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' }
const VISAO_GERAL_GERENTE = {
	equipe: { corretoresAtivos: 0, correspondentesAtivos: 0, convitesPendentes: 0 },
	liberacoes: [],
	desistencias: [],
	pedidosDoTitular: [],
}

type RespostaDoPerfil = 'desativada' | 'ativa' | 'erro-500' | 'rede'

interface ApiFalsa {
	perfil: RespostaDoPerfil
	leiturasDoPerfil: number
	/** O /logout de todas as sessões (o "Sair" que encerra). */
	logout: number
	/** O /logout com `scope=local` (o aviso que confirma a conta desativada, D-14). */
	logoutLocal: number
	/** Segura a resposta do `/equipe/me` (ms): a leitura em voo, para a trava das duas ações. */
	atrasoDoPerfil: number
	/** Segura a resposta do `/auth/v1/logout` (ms): o "Sair" em voo. */
	atrasoDoLogout: number
}

function responder(route: Route, status: number, corpo: unknown) {
	return route.fulfill({
		status,
		headers: CORS,
		contentType: 'application/json',
		body: JSON.stringify(corpo),
	})
}

/** A API falsa: o `/equipe/me` muda por `api.perfil`, e `rotas` responde o resto da tela em teste. */
async function montarApi(
	page: Page,
	rotas: (api: ApiFalsa, caminho: string, metodo: string, route: Route) => Promise<boolean> = async () =>
		false,
) {
	const api: ApiFalsa = {
		perfil: 'ativa',
		leiturasDoPerfil: 0,
		logout: 0,
		logoutLocal: 0,
		atrasoDoPerfil: 0,
		atrasoDoLogout: 0,
	}
	await page.route(/\/auth\/v1\/logout/, async route => {
		// o `signOut({ scope: 'local' })` do aviso (D-14) também chama o /logout, com `scope=local`: conta à parte
		if (new URL(route.request().url()).searchParams.get('scope') === 'local') api.logoutLocal++
		else api.logout++
		if (api.atrasoDoLogout) await new Promise(r => setTimeout(r, api.atrasoDoLogout))
		return route.fulfill({ status: 204, body: '' })
	})
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') {
			api.leiturasDoPerfil++
			if (api.atrasoDoPerfil) await new Promise(r => setTimeout(r, api.atrasoDoPerfil))
			if (api.perfil === 'rede') return route.abort('failed')
			if (api.perfil === 'erro-500') return responder(route, 500, { error: 'ERRO_INESPERADO' })
			if (api.perfil === 'desativada') return responder(route, 403, { error: 'CONTA_DESATIVADA' })
			return responder(route, 200, PERFIL_GERENTE)
		}
		if (await rotas(api, caminho, req.method(), route)) return
		if (caminho === '/hub/dono/visao-geral') return responder(route, 200, VISAO_GERAL_GERENTE)
		return responder(route, 404, { error: 'ROTA_FALSA_INEXISTENTE' })
	})
	return api
}

async function entrar(page: Page, { comFatorMfaVerificado = false, login = '/dwhub/login' } = {}) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado })
	await page.goto(login)
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
}

/** Entra com o perfil lendo normalmente (a sessão fica gravada) e só então muda o que a API responde. */
async function entrarEDepoisMudar(page: Page, api: ApiFalsa, depois: RespostaDoPerfil) {
	await entrar(page)
	await expect(page).toHaveURL(/\/dwhub$/)
	await expect(page.locator('.dwhub-estado')).toHaveCount(0)
	api.perfil = depois
}

const titulo = (page: Page, texto: string) => page.getByRole('heading', { name: texto })
const tentarDeNovo = (page: Page) => page.getByRole('button', { name: 'Tentar de novo' })
const sair = (page: Page) => page.getByRole('button', { name: 'Sair' })

/** O aviso, com o `?destino=` da tela de onde a pessoa saiu (codificado), ou sem ele vindo do início do Hub. */
function urlDoAviso(destino?: string) {
	const sufixo = destino
		? `\\?destino=${encodeURIComponent(destino).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`
		: ''
	return new RegExp(`/dwhub/conta-desativada${sufixo}$`)
}

async function esperarOAviso(page: Page, destino?: string) {
	// 15 s: a primeira rota a compilar no `next dev` leva mais que os 5 s padrão
	await expect(page).toHaveURL(urlDoAviso(destino), { timeout: 15_000 })
	await expect(titulo(page, 'Sua conta está desativada')).toBeVisible()
}

function temSessaoGravada(page: Page) {
	return page.evaluate(() =>
		Object.keys(localStorage).some(k => k.startsWith('sb-') && k.includes('auth-token')),
	)
}

const EQUIPE_DE_UM = {
	indicadores: {
		corretoresAtivos: 1,
		corretoresSemLeadNaSemana: 0,
		correspondentesAtivos: 0,
		cargaMediaDoCorrespondente: 0,
		convitesPendentes: 0,
		conviteMaisAntigoEm: null,
	},
	contagem: {
		TODOS: 1,
		CORRETORES: 1,
		CORRESPONDENTES: 0,
		ADMINISTRADORES: 0,
		FINANCEIRO: 0,
		DESATIVADOS: 0,
	},
	pessoas: [
		{
			id: 'c1',
			nome: 'Caio Rocha',
			email: 'caio@dw.com',
			papel: 'CORRETOR',
			carga: 0,
			situacao: 'ATIVO',
			ultimaAtividadeEm: null,
			acoes: ['DESATIVAR'],
		},
	],
}

test.describe('Conta desativada', () => {
	test('o login aceito com /equipe/me 403 CONTA_DESATIVADA vai ao aviso, com o e-mail da sessão', async ({
		page,
	}) => {
		const api = await montarApi(page)
		api.perfil = 'desativada'

		await entrar(page)

		await esperarOAviso(page)
		await expect(page.getByText('Fale com o gerente para reativar.')).toBeVisible()
		await expect(page.getByText(EMAIL_DA_SESSAO)).toBeVisible()
		// D-14: confirmada a conta desativada, a sessão local acaba (o e-mail fica guardado na tela), pelo
		// `signOut` local, e não pelo de todas as sessões
		await expect.poll(() => temSessaoGravada(page)).toBe(false)
		expect(api.logoutLocal).toBeGreaterThan(0)
		expect(api.logout).toBe(0)
		await expect(page.getByText(EMAIL_DA_SESSAO)).toBeVisible()
	})

	test('na falha da leitura, a sessão fica', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'erro-500')

		await page.goto('/dwhub/conta-desativada')

		await expect(titulo(page, 'Não foi possível conferir a sua conta agora.')).toBeVisible()
		expect(await temSessaoGravada(page)).toBe(true)
	})

	test('o aviso não recarrega sozinho: nem navega, nem relê o perfil, depois de assentar', async ({
		page,
	}) => {
		const api = await montarApi(page)
		api.perfil = 'desativada'
		await entrar(page)
		await esperarOAviso(page)
		await expect(page.getByText(EMAIL_DA_SESSAO)).toBeVisible()

		const leiturasAntes = api.leiturasDoPerfil
		let navegacoes = 0
		page.on('framenavigated', frame => {
			if (frame === page.mainFrame()) navegacoes++
		})
		await page.waitForTimeout(3_000)

		expect(navegacoes).toBe(0)
		expect(api.leiturasDoPerfil).toBe(leiturasAntes)
		await expect(titulo(page, 'Sua conta está desativada')).toBeVisible()
	})

	/**
	 * D-17: o aviso é tela de entrada, e o "Sair" de tela de entrada com `?destino=` leva o destino (§4,
	 * #279). Com a sessão já encerrada pelo aviso (D-14), o `sair()` não vai à rede.
	 */
	test('"Sair" com a conta desativada vai ao login com o destino', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'desativada')
		await page.goto('/dwhub/conta-desativada?destino=%2Fdwhub%2Fequipe')
		await esperarOAviso(page, '/dwhub/equipe')
		await expect.poll(() => temSessaoGravada(page)).toBe(false)
		const locais = api.logoutLocal

		await sair(page).click()

		await expect(page).toHaveURL(/\/dwhub\/login\?destino=%2Fdwhub%2Fequipe$/)
		expect(api.logout).toBe(0)
		expect(api.logoutLocal).toBe(locais)
		expect(await temSessaoGravada(page)).toBe(false)
	})

	/**
	 * O `signOut` local do aviso pode não encerrar a sessão (o auth-js devolve `{ error }` sem removê-la quando
	 * a renovação do token falha na rede): o "Sair" encerra de novo, em vez de confiar que ela já acabou. A
	 * renovação que falha na hora exata é difícil de encenar; o teste põe de volta a sessão que ficou.
	 */
	test('"Sair" encerra a sessão que o signOut local do aviso não conseguiu encerrar', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'desativada')
		const gravada = await page.evaluate(() => {
			const chave = Object.keys(localStorage).find(k => k.startsWith('sb-') && k.includes('auth-token'))
			return chave ? [chave, localStorage.getItem(chave) ?? ''] : null
		})
		expect(gravada).not.toBeNull()
		await page.goto('/dwhub/conta-desativada')
		await esperarOAviso(page)
		await expect.poll(() => temSessaoGravada(page)).toBe(false)
		await page.evaluate(([chave, valor]) => localStorage.setItem(chave, valor), gravada as [string, string])
		expect(await temSessaoGravada(page)).toBe(true)

		await sair(page).click()

		await expect.poll(() => api.logout).toBe(1)
		await expect(page).toHaveURL(/\/dwhub\/login$/)
		expect(await temSessaoGravada(page)).toBe(false)
	})

	test('"Sair" na falha da leitura encerra a sessão e vai ao login com o destino', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'erro-500')

		await page.goto('/dwhub/conta-desativada?destino=%2Fdwhub%2Fequipe')
		await expect(titulo(page, 'Não foi possível conferir a sua conta agora.')).toBeVisible()
		await sair(page).click()

		await expect.poll(() => api.logout).toBe(1)
		await expect(page).toHaveURL(/\/dwhub\/login\?destino=%2Fdwhub%2Fequipe$/)
		expect(await temSessaoGravada(page)).toBe(false)
	})

	test('"Sair" ainda carregando encerra a sessão e vai ao login com o destino', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'desativada')
		api.atrasoDoPerfil = 3_000

		await page.goto('/dwhub/conta-desativada?destino=%2Fdwhub%2Fequipe')
		await expect(page.getByText('Carregando…')).toBeVisible()
		await sair(page).click()

		await expect.poll(() => api.logout).toBe(1)
		await expect(page).toHaveURL(/\/dwhub\/login\?destino=%2Fdwhub%2Fequipe$/)
	})

	test('reativada, quem abre o aviso vai ao Hub', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'ativa')

		await page.goto('/dwhub/conta-desativada')

		await expect(page).toHaveURL(/\/dwhub$/)
		await expect(titulo(page, 'Sua conta está desativada')).toHaveCount(0)
	})

	test('reativada, quem abre o aviso com destino vai a ele', async ({ page }) => {
		const api = await montarApi(page, async (_api, caminho, _metodo, route) => {
			if (caminho !== '/hub/admin/equipe') return false
			await responder(route, 200, EQUIPE_DE_UM)
			return true
		})
		await entrarEDepoisMudar(page, api, 'ativa')

		await page.goto('/dwhub/conta-desativada?destino=%2Fdwhub%2Fequipe')

		await expect(page).toHaveURL(/\/dwhub\/equipe$/)
	})

	/**
	 * §4: a tela de onde a pessoa saiu vai junto ao aviso e, com a sessão perdida (D-14), ao login; depois
	 * da reativação, a pessoa entra e volta a ela. Só o "Sair" vai sem o destino.
	 */
	test('o destino vai ao aviso, ao login da sessão perdida, e a reativada volta à tela de onde saiu', async ({
		page,
	}) => {
		const api = await montarApi(page, async (apiFalsa, caminho, _metodo, route) => {
			if (caminho !== '/hub/admin/equipe') return false
			if (apiFalsa.perfil === 'desativada') await responder(route, 403, { error: 'CONTA_DESATIVADA' })
			else await responder(route, 200, EQUIPE_DE_UM)
			return true
		})
		await entrarEDepoisMudar(page, api, 'desativada')

		// 'commit': a página troca de endereço (`location.replace`) antes do `load`, e o goto abortaria
		await page.goto('/dwhub/equipe', { waitUntil: 'commit' })
		await esperarOAviso(page, '/dwhub/equipe')
		await expect.poll(() => temSessaoGravada(page)).toBe(false)

		// sem a sessão, o aviso aberto de novo manda ao login, com o destino
		await page.reload()
		await expect(page).toHaveURL(/\/dwhub\/login\?destino=%2Fdwhub%2Fequipe$/, { timeout: 15_000 })

		api.perfil = 'ativa'
		await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()
		await expect(page).toHaveURL(/\/dwhub\/equipe$/, { timeout: 15_000 })
		await expect(page.getByText('Caio Rocha')).toBeVisible()
	})

	/** §3, "Duas ações da mesma tela em voo", e §6: o "Tentar de novo" não desmonta o corpo nem os botões. */
	test('tentando de novo, o corpo fica, o foco fica no botão e o "Sair" não age', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'erro-500')
		await page.goto('/dwhub/conta-desativada')
		await expect(titulo(page, 'Não foi possível conferir a sua conta agora.')).toBeVisible()

		api.atrasoDoPerfil = 2_500
		await tentarDeNovo(page).focus()
		await page.keyboard.press('Enter')

		await expect(tentarDeNovo(page)).toHaveAttribute('aria-busy', 'true')
		await expect(titulo(page, 'Não foi possível conferir a sua conta agora.')).toBeVisible()
		await expect(page.getByText('Carregando…')).toHaveCount(0)
		await expect(tentarDeNovo(page)).toBeFocused()
		await expect(sair(page)).toHaveAttribute('aria-disabled', 'true')
		await expect(sair(page)).not.toHaveAttribute('disabled', /.*/)

		// `force`: sem ele o Playwright espera o botão religar (ele lê o aria-disabled) e clica depois
		await sair(page).click({ force: true })
		await page.waitForTimeout(500)
		expect(api.logout).toBe(0)
		await expect(page).toHaveURL(/\/dwhub\/conta-desativada$/)

		// a leitura volta (ainda 500): os dois religam
		await expect(tentarDeNovo(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 5_000 })
		await expect(sair(page)).not.toHaveAttribute('aria-disabled', 'true')
	})

	test('o "Tentar de novo" que volta com a conta desativada leva o foco ao título do aviso', async ({
		page,
	}) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'erro-500')
		await page.goto('/dwhub/conta-desativada')
		await expect(titulo(page, 'Não foi possível conferir a sua conta agora.')).toBeVisible()

		api.perfil = 'desativada'
		await tentarDeNovo(page).focus()
		await page.keyboard.press('Enter')

		await expect(titulo(page, 'Sua conta está desativada')).toBeVisible()
		await expect(titulo(page, 'Sua conta está desativada')).toBeFocused()
	})

	test('saindo, o "Tentar de novo" não lê de novo', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'erro-500')
		await page.goto('/dwhub/conta-desativada')
		await expect(titulo(page, 'Não foi possível conferir a sua conta agora.')).toBeVisible()

		api.atrasoDoLogout = 2_500
		const leiturasAntes = api.leiturasDoPerfil
		await sair(page).click()
		await expect(page.getByRole('button', { name: 'Saindo…' })).toHaveAttribute('aria-busy', 'true')
		await expect(tentarDeNovo(page)).toHaveAttribute('aria-disabled', 'true')

		await tentarDeNovo(page).click({ force: true })
		await page.waitForTimeout(500)
		expect(api.leiturasDoPerfil).toBe(leiturasAntes)

		await expect(page).toHaveURL(/\/dwhub\/login$/, { timeout: 10_000 })
	})

	/** D-15: obrigar a cadastrar um fator numa conta desativada é pior que mostrar o aviso a quem só tem a senha. */
	for (const comFatorMfaVerificado of [false, true])
		test(`com o 2FA exigido, o login ${comFatorMfaVerificado ? 'com' : 'sem'} fator vai ao aviso antes do 2FA`, {
			tag: '@2fa',
		}, async ({ page }) => {
			const api = await montarApi(page)
			api.perfil = 'desativada'
			const visitadas: string[] = []
			page.on('framenavigated', frame => {
				if (frame === page.mainFrame()) visitadas.push(new URL(frame.url()).pathname)
			})

			await entrar(page, { comFatorMfaVerificado, login: '/dwhub/login?destino=%2Fdwhub%2Fequipe' })

			await esperarOAviso(page, '/dwhub/equipe')
			expect(visitadas.filter(p => p.includes('duas-etapas'))).toEqual([])
		})

	/**
	 * D-15 estendida: a sessão aal1 que ficou no navegador (a conta foi desativada depois de a pessoa passar
	 * pela senha) não vai ao 2FA ao abrir o Hub: o guard lê `/equipe/me` antes e manda ao aviso, com o destino.
	 */
	for (const comFatorMfaVerificado of [false, true])
		test(`com o 2FA exigido, a sessão aal1 ${comFatorMfaVerificado ? 'com' : 'sem'} fator de uma conta desativada abre o aviso, não o 2FA`, {
			tag: '@2fa',
		}, async ({ page }) => {
			const api = await montarApi(page)
			// a leitura do login falha: segue ao 2FA com a sessão aal1 gravada, como antes do D-15
			api.perfil = 'erro-500'
			await entrar(page, { comFatorMfaVerificado })
			await expect(page).toHaveURL(
				comFatorMfaVerificado ? /\/dwhub\/duas-etapas/ : /\/dwhub\/ativar-duas-etapas/,
			)
			expect(await temSessaoGravada(page)).toBe(true)

			api.perfil = 'desativada'
			const visitadas: string[] = []
			page.on('framenavigated', frame => {
				if (frame === page.mainFrame()) visitadas.push(new URL(frame.url()).pathname)
			})
			await page.goto('/dwhub/equipe', { waitUntil: 'commit' })

			await esperarOAviso(page, '/dwhub/equipe')
			expect(visitadas.filter(p => p.includes('duas-etapas'))).toEqual([])

			// D-17, o caso do revisor: o aviso montou sobre a sessão aal1 que ficou no navegador; o "Sair" leva
			// o destino de quem está no teclado ao login
			await sair(page).click()
			await expect(page).toHaveURL(/\/dwhub\/login\?destino=%2Fdwhub%2Fequipe$/)
			expect(await temSessaoGravada(page)).toBe(false)
		})

	for (const falha of ['erro-500', 'rede'] as const) {
		test(`/equipe/me falhando por ${falha === 'rede' ? 'rede' : '500'} não afirma a conta desativada`, async ({
			page,
		}) => {
			const api = await montarApi(page)
			await entrarEDepoisMudar(page, api, falha)

			await page.goto('/dwhub/conta-desativada')

			await expect(titulo(page, 'Não foi possível conferir a sua conta agora.')).toBeVisible()
			await expect(page.getByText('Sua conta está desativada')).toHaveCount(0)
			await expect(tentarDeNovo(page)).toBeVisible()
			await expect(sair(page)).toBeVisible()
			await expect(page).toHaveURL(/\/dwhub\/conta-desativada$/)

			// "Tentar de novo" lê outra vez; com a API de volta, o Hub abre
			const antes = api.leiturasDoPerfil
			api.perfil = 'ativa'
			await tentarDeNovo(page).click()
			await expect.poll(() => api.leiturasDoPerfil).toBeGreaterThan(antes)
			await expect(page).toHaveURL(/\/dwhub$/)
		})
	}

	test('uma escrita que recebe 403 CONTA_DESATIVADA no meio de uma tela do Hub vai ao aviso', async ({
		page,
	}) => {
		let escritaRecusada = false
		const api = await montarApi(page, async (apiFalsa, caminho, metodo, route) => {
			if (caminho === '/hub/admin/equipe') {
				await responder(route, 200, EQUIPE_DE_UM)
				return true
			}
			if (caminho === '/equipe/c1/ativo' && metodo === 'PATCH') {
				escritaRecusada = true
				// a partir daqui a conta está desativada: o aviso a confirma em /equipe/me
				apiFalsa.perfil = 'desativada'
				await responder(route, 403, { error: 'CONTA_DESATIVADA' })
				return true
			}
			return false
		})
		await entrar(page)
		await expect(page).toHaveURL(/\/dwhub$/)
		await page.goto('/dwhub/equipe')
		await page
			.getByRole('row')
			.filter({ hasText: 'Caio Rocha' })
			.getByRole('button', { name: 'Desativar', exact: true })
			.click()
		const dialogo = page.getByRole('dialog', { name: 'Desativar Caio Rocha' })
		await dialogo.getByRole('button', { name: 'Desativar', exact: true }).click()

		await esperarOAviso(page, '/dwhub/equipe')
		expect(escritaRecusada).toBe(true)
		expect(api.logout).toBe(0)
	})

	test('a tela do estoque do Gerente recebendo 403 CONTA_DESATIVADA vai ao aviso, não ao login', async ({
		page,
	}) => {
		let lida = false
		const api = await montarApi(page, async (apiFalsa, caminho, _metodo, route) => {
			if (caminho === '/empreendimentos-admin/e1') {
				lida = true
				apiFalsa.perfil = 'desativada'
				await responder(route, 403, { error: 'CONTA_DESATIVADA' })
				return true
			}
			return false
		})
		await entrar(page)
		await expect(page).toHaveURL(/\/dwhub$/)

		// 'commit': a página troca de endereço (`location.replace`) antes do `load`, e o goto abortaria
		await page.goto('/dwhub/imoveis/e1/editar', { waitUntil: 'commit' })

		await esperarOAviso(page, '/dwhub/imoveis/e1/editar')
		expect(lida).toBe(true)
		expect(api.logout).toBe(0)
		await expect(page).not.toHaveURL(/\/dwhub\/login/)
	})

	test.describe('no celular', () => {
		test.use({ viewport: { width: 390, height: 844 } })

		for (const situacao of ['desativada', 'erro-500'] as const) {
			test(`a 390 px o aviso (${situacao}) não rola para o lado`, async ({ page }) => {
				const api = await montarApi(page)
				await entrarEDepoisMudar(page, api, situacao)

				await page.goto('/dwhub/conta-desativada')

				await expect(
					titulo(
						page,
						situacao === 'desativada'
							? 'Sua conta está desativada'
							: 'Não foi possível conferir a sua conta agora.',
					),
				).toBeVisible()
				await expect(sair(page)).toBeVisible()
				const { rolagem, largura } = await page.evaluate(() => ({
					rolagem: document.documentElement.scrollWidth,
					largura: document.documentElement.clientWidth,
				}))
				expect(rolagem).toBeLessThanOrEqual(largura)
			})
		}
	})
})
