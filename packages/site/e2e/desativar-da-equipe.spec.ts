import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Anexo B, item 43: desativar alguém da equipe (A11, D03). Antes era um clique no link da linha, e o
 * correspondente saía com os processos presos à conta inativa. Agora quem não tem nada a passar
 * adiante confirma num diálogo; o correspondente com processo aberto escolhe quem os recebe.
 *
 * A API é falsa, em `page.route`, e responde o que o `DesativarUsuario` responderia.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

interface Pessoa {
	id: string
	nome: string
	email: string
	papel: 'CORRETOR' | 'CORRESPONDENTE' | 'GERENTE'
	carga: number | null
	situacao: 'ATIVO' | 'DESATIVADO'
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

/** `processosNaApi`: o que a API conta quando diverge da carga da tela. */
async function montar(
	page: Page,
	pessoas: Pessoa[],
	processosNaApi: Record<string, number> = {},
	/** Atraso da releitura da equipe depois de uma desativação, em ms. */
	atrasoDaReleitura = 0,
) {
	const patches: { id: string; corpo: unknown }[] = []
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/hub/dono/visao-geral')
			return responder(route, 200, { equipe: {}, liberacoes: [], desistencias: [], pedidosDoTitular: [] })
		if (caminho === '/hub/admin/equipe') {
			if (patches.length > 0 && atrasoDaReleitura) await new Promise(r => setTimeout(r, atrasoDaReleitura))
			return responder(route, 200, {
				indicadores: {
					corretoresAtivos: 1,
					corretoresSemLeadNaSemana: 0,
					correspondentesAtivos: 2,
					cargaMediaDoCorrespondente: 1,
					convitesPendentes: 0,
					conviteMaisAntigoEm: null,
				},
				contagem: {
					TODOS: pessoas.length,
					CORRETORES: 1,
					CORRESPONDENTES: 2,
					ADMINISTRADORES: 0,
					FINANCEIRO: 0,
					DESATIVADOS: 0,
				},
				pessoas: pessoas.map(p => ({
					...p,
					ultimaAtividadeEm: null,
					acoes: p.situacao === 'ATIVO' ? ['DESATIVAR'] : ['REATIVAR'],
				})),
			})
		}
		const ativo = /^\/equipe\/([^/]+)\/ativo$/.exec(caminho)
		if (ativo && req.method() === 'PATCH') {
			const corpo = JSON.parse(req.postData() ?? '{}')
			patches.push({ id: ativo[1] as string, corpo })
			const p = pessoas.find(x => x.id === ativo[1])
			if (!p) return responder(route, 404, { error: 'USUARIO_NAO_ENCONTRADO' })
			if (p.papel === 'CORRESPONDENTE' && (processosNaApi[p.id] ?? p.carga ?? 0) > 0 && !corpo.destinoId)
				return responder(route, 422, { error: 'PROCESSOS_SEM_DESTINO' })
			p.situacao = corpo.ativo ? 'ATIVO' : 'DESATIVADO'
			return responder(route, 200, { id: p.id, ativo: corpo.ativo })
		}
		return responder(route, 404, { error: 'ROTA_FALSA_INEXISTENTE' })
	})
	return patches
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const equipe = (): Pessoa[] => [
	{ id: 'c1', nome: 'Caio Rocha', email: 'caio@dw.com', papel: 'CORRETOR', carga: 0, situacao: 'ATIVO' },
	{
		id: 'r1',
		nome: 'Rodrigo Caldas',
		email: 'rodrigo@dw.com',
		papel: 'CORRESPONDENTE',
		carga: 3,
		situacao: 'ATIVO',
	},
	{
		id: 'b1',
		nome: 'Beatriz Melo',
		email: 'beatriz@dw.com',
		papel: 'CORRESPONDENTE',
		carga: 1,
		situacao: 'ATIVO',
	},
]

const desativarDe = (page: Page, nome: string) =>
	page.getByRole('row').filter({ hasText: nome }).getByRole('button', { name: 'Desativar', exact: true })

test.describe('Hub · desativar alguém da equipe', () => {
	test('sem nada a passar adiante, pergunta antes; cancelar não chama a API', async ({ page }) => {
		const patches = await montar(page, equipe())
		await entrar(page)
		await page.goto('/dwhub/equipe')

		await desativarDe(page, 'Caio Rocha').click()
		const dialogo = page.getByRole('dialog', { name: 'Desativar Caio Rocha' })
		await expect(dialogo).toBeVisible()
		await dialogo.getByRole('button', { name: 'Cancelar' }).click()
		await expect(dialogo).toHaveCount(0)
		expect(patches).toEqual([])

		await desativarDe(page, 'Caio Rocha').click()
		await dialogo.getByRole('button', { name: 'Desativar', exact: true }).click()
		await expect(dialogo).toHaveCount(0)
		expect(patches).toEqual([{ id: 'c1', corpo: { ativo: false } }])
	})

	/** Task 48: o 403 da desativação dizia "Não foi possível concluir. Tente de novo.", e tentar não resolve. */
	test('a API recusando por papel, o diálogo diz que falta permissão', async ({ page }) => {
		await montar(page, equipe())
		await page.route(`${API}/equipe/c1/ativo`, route =>
			route.request().method() === 'OPTIONS'
				? route.fulfill({ status: 204, headers: CORS })
				: responder(route, 403, { error: 'NAO_AUTORIZADO' }),
		)
		await entrar(page)
		await page.goto('/dwhub/equipe')

		await desativarDe(page, 'Caio Rocha').click()
		const dialogo = page.getByRole('dialog', { name: 'Desativar Caio Rocha' })
		await dialogo.getByRole('button', { name: 'Desativar', exact: true }).click()

		await expect(dialogo.getByRole('alert')).toHaveText('Você não tem permissão para fazer isso.')
	})

	test('a confirmação só fecha com a lista já relida', async ({ page }) => {
		await montar(page, equipe(), {}, 1_500)
		await entrar(page)
		await page.goto('/dwhub/equipe')

		await desativarDe(page, 'Caio Rocha').click()
		const dialogo = page.getByRole('dialog', { name: 'Desativar Caio Rocha' })
		await dialogo.getByRole('button', { name: 'Desativar', exact: true }).click()
		await expect(dialogo).toHaveCount(0, { timeout: 5_000 })
		// fechado antes da releitura, o Caio seguia ativo, com o "Desativar" ligado, por uma ida à API
		expect(await desativarDe(page, 'Caio Rocha').count()).toBe(0)
	})

	/**
	 * Task 46: o diálogo feito à mão (D03.1) não tinha o que o `aria-modal` promete. O foco ficava no botão
	 * atrás do fundo, o Tab andava pela A11 e o Esc não fechava.
	 */
	test('pelo teclado: o foco entra no diálogo, o Tab fica dentro, o Esc fecha e o foco volta ao botão', async ({
		page,
	}) => {
		const patches = await montar(page, equipe())
		await entrar(page)
		await page.goto('/dwhub/equipe')

		const botao = desativarDe(page, 'Rodrigo Caldas')
		await botao.focus()
		await page.keyboard.press('Enter')
		const dialogo = page.getByRole('dialog', { name: 'Desativar Rodrigo Caldas' })
		await expect(dialogo).toBeVisible()
		await expect(dialogo).toHaveAccessibleDescription(/Correspondente · 3 processos abertos/)

		const focoDentro = () => dialogo.evaluate(el => el.contains(document.activeElement))
		await expect.poll(focoDentro).toBe(true)
		for (let i = 0; i < 8; i++) {
			await page.keyboard.press('Tab')
			expect(await focoDentro()).toBe(true)
		}
		await page.keyboard.press('Shift+Tab')
		expect(await focoDentro()).toBe(true)

		await page.keyboard.press('Escape')
		await expect(dialogo).toHaveCount(0)
		await expect(botao).toBeFocused()
		expect(patches).toEqual([])
	})

	test('o correspondente com processos só sai escolhendo quem os recebe', async ({ page }) => {
		const patches = await montar(page, equipe())
		await entrar(page)
		await page.goto('/dwhub/equipe')

		await desativarDe(page, 'Rodrigo Caldas').click()
		const dialogo = page.getByRole('dialog', { name: 'Desativar Rodrigo Caldas' })
		await expect(dialogo.getByText('Correspondente · 3 processos abertos')).toBeVisible()
		const confirmar = dialogo.getByRole('button', { name: 'Desativar e transferir' })
		await expect(confirmar).toBeDisabled()
		// só o outro correspondente ativo; o corretor não recebe processo
		const campo = dialogo.getByLabel('Quem recebe os processos')
		await expect(campo.locator('option', { hasText: 'Beatriz Melo' })).toHaveCount(1)
		await expect(campo.locator('option', { hasText: 'Caio Rocha' })).toHaveCount(0)
		await campo.selectOption('b1')
		await confirmar.click()

		await expect(dialogo).toHaveCount(0)
		expect(patches).toEqual([{ id: 'r1', corpo: { ativo: false, destinoId: 'b1' } }])
	})

	test('se a API pede o destino que a tela não viu, a confirmação vira o diálogo do destino', async ({
		page,
	}) => {
		const pessoas = equipe()
		// a tela conta zero, mas a API ainda acha processo aberto
		;(pessoas[2] as Pessoa).carga = 0
		const patches = await montar(page, pessoas, { b1: 2 })
		await entrar(page)
		await page.goto('/dwhub/equipe')

		await desativarDe(page, 'Beatriz Melo').click()
		await page
			.getByRole('dialog', { name: 'Desativar Beatriz Melo' })
			.getByRole('button', { name: 'Desativar', exact: true })
			.click()
		await expect(page.getByLabel('Quem recebe os processos')).toBeVisible()
		expect(patches).toEqual([{ id: 'b1', corpo: { ativo: false } }])
	})
})
