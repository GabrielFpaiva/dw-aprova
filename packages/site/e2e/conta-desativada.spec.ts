import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 106, frente C: a conta desativada pelo Gerente (403 `CONTA_DESATIVADA`) vai ao aviso
 * `/dwhub/conta-desativada`, e não ao login (C-C8, C-C12, C-C16).
 *
 * - O aviso confere por conta própria `GET /equipe/me`: reativada vai ao Hub, sem sessão ao login, e a
 *   falha (500 ou rede) diz "Não foi possível conferir a sua conta agora.", com "Tentar de novo" e "Sair".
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
	logout: number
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
	const api: ApiFalsa = { perfil: 'ativa', leiturasDoPerfil: 0, logout: 0 }
	await page.route(/\/auth\/v1\/logout/, route => {
		api.logout++
		return route.fulfill({ status: 204, body: '' })
	})
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') {
			api.leiturasDoPerfil++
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

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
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

async function esperarOAviso(page: Page) {
	// 15 s: a primeira rota a compilar no `next dev` leva mais que os 5 s padrão
	await expect(page).toHaveURL(/\/dwhub\/conta-desativada$/, { timeout: 15_000 })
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
		// o aviso não encerra a sessão: quem sai é a pessoa, pelo botão
		expect(api.logout).toBe(0)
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

	test('"Sair" encerra a sessão e vai ao login', async ({ page }) => {
		const api = await montarApi(page)
		api.perfil = 'desativada'
		await entrar(page)
		await esperarOAviso(page)

		await sair(page).click()

		await expect.poll(() => api.logout).toBe(1)
		await expect(page).toHaveURL(/\/dwhub\/login/)
		expect(await temSessaoGravada(page)).toBe(false)
	})

	test('reativada, quem abre o aviso vai ao Hub', async ({ page }) => {
		const api = await montarApi(page)
		await entrarEDepoisMudar(page, api, 'ativa')

		await page.goto('/dwhub/conta-desativada')

		await expect(page).toHaveURL(/\/dwhub$/)
		await expect(titulo(page, 'Sua conta está desativada')).toHaveCount(0)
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

		await esperarOAviso(page)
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

		await esperarOAviso(page)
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
