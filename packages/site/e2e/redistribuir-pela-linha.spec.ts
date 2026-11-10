import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 26 (decisão de 12/10): o "Redistribuir" da linha da equipe passa tudo de uma vez — a carteira
 * inteira do corretor (`POST /equipe/:id/carteira`) ou todos os processos abertos do correspondente
 * (`POST /equipe/redistribuicao` com a origem). A pessoa fica na equipe. A API é falsa, em `page.route`.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}
const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

interface Pessoa {
	id: string
	nome: string
	email: string
	papel: 'CORRETOR' | 'CORRESPONDENTE'
	carga: number
}

async function montar(page: Page, recusa?: string, status = 422) {
	const pessoas: Pessoa[] = [
		{ id: 'c1', nome: 'Marina Souza', email: 'marina@dw.com', papel: 'CORRETOR', carga: 32 },
		{ id: 'c2', nome: 'Diego Barros', email: 'diego@dw.com', papel: 'CORRETOR', carga: 27 },
		{ id: 'r1', nome: 'Rodrigo Caldas', email: 'rodrigo@dw.com', papel: 'CORRESPONDENTE', carga: 23 },
		{ id: 'r2', nome: 'Fernanda Melo', email: 'fernanda@dw.com', papel: 'CORRESPONDENTE', carga: 19 },
	]
	const chamadas: { caminho: string; corpo: unknown }[] = []
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/hub/dono/visao-geral')
			return responder(route, 200, { equipe: {}, liberacoes: [], desistencias: [], pedidosDoTitular: [] })
		if (caminho === '/hub/admin/equipe')
			return responder(route, 200, {
				indicadores: {
					corretoresAtivos: 2,
					corretoresSemLeadNaSemana: 0,
					correspondentesAtivos: 2,
					cargaMediaDoCorrespondente: 21,
					convitesPendentes: 0,
					conviteMaisAntigoEm: null,
				},
				contagem: {
					TODOS: 4,
					CORRETORES: 2,
					CORRESPONDENTES: 2,
					ADMINISTRADORES: 0,
					FINANCEIRO: 0,
					DESATIVADOS: 0,
				},
				pessoas: pessoas.map(p => ({
					...p,
					ultimaAtividadeEm: null,
					situacao: 'ATIVO',
					acoes: ['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'],
				})),
			})
		const carteira = /^\/equipe\/([^/]+)\/carteira$/.exec(caminho)
		if ((carteira || caminho === '/equipe/redistribuicao') && req.method() === 'POST') {
			const corpo = req.postDataJSON() as { destinoId: string; origemId?: string }
			chamadas.push({ caminho, corpo })
			if (recusa) {
				// a outra pessoa já passou: a carga relida é zero
				if (recusa === 'CARTEIRA_VAZIA') for (const p of pessoas) if (p.id === carteira?.[1]) p.carga = 0
				return responder(route, status, { error: recusa })
			}
			const origem = pessoas.find(p => p.id === (carteira?.[1] ?? corpo.origemId)) as Pessoa
			const destino = pessoas.find(p => p.id === corpo.destinoId) as Pessoa
			const n = origem.carga
			destino.carga += n
			origem.carga = 0
			return responder(
				route,
				200,
				carteira
					? { movidos: { clientes: n, negociacoes: 1, interesses: 0, visitas: 0, leads: 0 } }
					: { movidos: n },
			)
		}
		return responder(route, 404, { error: 'ROTA_FALSA_INEXISTENTE' })
	})
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/equipe')
	return chamadas
}

const linha = (page: Page, nome: string) => page.getByRole('row').filter({ hasText: nome })

/**
 * Task 118: a D03 aberta na aba Administradores, que só traz gerentes. Os destinos da carteira da gerente vêm de uma
 * leitura própria (`?aba=CORRETORES`), e não da aba: é o que a correção `becd5d95` fechou. A leitura dos corretores
 * traz um desativado, que não pode aparecer entre as opções.
 */
async function montarAdministradores(page: Page) {
	const chamadas: { caminho: string; corpo: unknown }[] = []
	const leiturasDeAba: string[] = []
	const indicadores = {
		corretoresAtivos: 2,
		corretoresSemLeadNaSemana: 0,
		correspondentesAtivos: 0,
		cargaMediaDoCorrespondente: 0,
		convitesPendentes: 0,
		conviteMaisAntigoEm: null,
	}
	const contagem = {
		TODOS: 4,
		CORRETORES: 3,
		CORRESPONDENTES: 0,
		ADMINISTRADORES: 1,
		FINANCEIRO: 0,
		DESATIVADOS: 1,
	}
	const pessoa = (id: string, nome: string, papel: string, carga: number, situacao = 'ATIVO') => ({
		id,
		nome,
		email: `${id}@dw.com`,
		papel,
		carga,
		ultimaAtividadeEm: null,
		situacao,
		acoes: ['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'],
	})
	const gerente = pessoa('g1', 'Beatriz Gerente', 'GERENTE', 12)
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const url = new URL(req.url())
		const caminho = url.pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' })
		if (caminho === '/hub/dono/visao-geral')
			return responder(route, 200, { equipe: {}, liberacoes: [], desistencias: [], pedidosDoTitular: [] })
		if (caminho === '/hub/admin/equipe') {
			const aba = url.searchParams.get('aba')
			leiturasDeAba.push(String(aba))
			const pessoas =
				aba === 'CORRETORES'
					? [
							pessoa('c1', 'Marina Souza', 'CORRETOR', 32),
							pessoa('c2', 'Diego Barros', 'CORRETOR', 27),
							pessoa('c3', 'Paulo Saiu', 'CORRETOR', 0, 'DESATIVADO'),
						]
					: [gerente]
			return responder(route, 200, { indicadores, contagem, pessoas })
		}
		if (caminho === '/equipe/g1/carteira' && req.method() === 'POST') {
			chamadas.push({ caminho, corpo: req.postDataJSON() })
			gerente.carga = 0
			return responder(route, 200, {
				movidos: { clientes: 12, negociacoes: 0, interesses: 0, visitas: 0, leads: 0 },
			})
		}
		return responder(route, 404, { error: 'ROTA_FALSA_INEXISTENTE' })
	})
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/equipe?aba=ADMINISTRADORES')
	return { chamadas, leiturasDeAba }
}

test.describe('Hub · redistribuir pela linha da equipe', () => {
	/**
	 * Review da #256: outro Gerente passou a carteira com o diálogo aberto. A API recusa a carteira vazia
	 * (`CARTEIRA_VAZIA`) em vez do "sucesso" com tudo zero, e a D03 relê e fecha o diálogo, com o texto.
	 */
	test('a carteira já foi passada por outra pessoa: a D03 relê e fecha, com o texto', async ({ page }) => {
		await montar(page, 'CARTEIRA_VAZIA', 409)

		await linha(page, 'Marina Souza').getByRole('button', { name: 'Redistribuir' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Passar a carteira de Marina Souza' })
		await dialogo.getByLabel('Quem recebe a carteira').selectOption({ label: 'Diego Barros' })
		await dialogo.getByRole('button', { name: 'Passar a carteira' }).click()

		await expect(dialogo).toHaveCount(0)
		await expect(
			page.getByText(
				'Não há mais o que passar: a carteira de Marina Souza já está vazia. A lista foi atualizada.',
			),
		).toBeVisible()
	})

	test('a carteira da Marina vai inteira para o Diego, e as duas linhas relidas mostram a carga nova', async ({
		page,
	}) => {
		const chamadas = await montar(page)

		await linha(page, 'Marina Souza').getByRole('button', { name: 'Redistribuir' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Passar a carteira de Marina Souza' })
		const passar = dialogo.getByRole('button', { name: 'Passar a carteira' })
		await expect(passar).toBeDisabled()
		await dialogo.getByLabel('Quem recebe a carteira').selectOption({ label: 'Diego Barros' })
		await passar.click()

		await expect(dialogo).toHaveCount(0)
		expect(chamadas).toEqual([{ caminho: '/equipe/c1/carteira', corpo: { destinoId: 'c2' } }])
		await expect(
			page.getByText('A carteira de Marina Souza passou para Diego Barros: 32 clientes e 1 negociação.'),
		).toBeVisible()
		await expect(linha(page, 'Marina Souza')).toContainText('0 clientes')
		await expect(linha(page, 'Diego Barros')).toContainText('59 clientes')
	})

	test('a carteira da gerente, aberta na aba Administradores, lista só corretores ativos e vai ao corretor escolhido', async ({
		page,
	}) => {
		const { chamadas, leiturasDeAba } = await montarAdministradores(page)

		await expect(linha(page, 'Beatriz Gerente')).toContainText('12 clientes')
		await linha(page, 'Beatriz Gerente').getByRole('button', { name: 'Redistribuir' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Passar a carteira de Beatriz Gerente' })
		const campo = dialogo.getByLabel('Quem recebe a carteira')
		// só os corretores ativos (vindos da leitura `?aba=CORRETORES`): nem a outra aba, nem o desativado
		await expect(campo.getByRole('option', { name: 'Marina Souza' })).toHaveCount(1)
		await expect(campo.getByRole('option', { name: 'Diego Barros' })).toHaveCount(1)
		await expect(campo.getByRole('option', { name: 'Paulo Saiu' })).toHaveCount(0)
		await expect(campo.getByRole('option', { name: 'Beatriz Gerente' })).toHaveCount(0)
		expect(leiturasDeAba).toContain('CORRETORES')
		await campo.selectOption({ label: 'Diego Barros' })
		await dialogo.getByRole('button', { name: 'Passar a carteira' }).click()

		await expect(dialogo).toHaveCount(0)
		expect(chamadas).toEqual([{ caminho: '/equipe/g1/carteira', corpo: { destinoId: 'c2' } }])
		await expect(
			page.getByText('A carteira de Beatriz Gerente passou para Diego Barros', { exact: false }),
		).toBeVisible()
		await expect(linha(page, 'Beatriz Gerente')).toContainText('0 clientes')
	})

	test('os processos do Rodrigo vão todos para a Fernanda, pela origem', async ({ page }) => {
		const chamadas = await montar(page)

		await linha(page, 'Rodrigo Caldas').getByRole('button', { name: 'Redistribuir' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Passar os processos de Rodrigo Caldas' })
		await dialogo.getByLabel('Quem recebe os processos').selectOption({ label: 'Fernanda Melo' })
		await dialogo.getByRole('button', { name: 'Passar os processos' }).click()

		await expect(dialogo).toHaveCount(0)
		expect(chamadas).toEqual([
			{ caminho: '/equipe/redistribuicao', corpo: { origemId: 'r1', destinoId: 'r2' } },
		])
		await expect(page.getByText('23 processos de Rodrigo Caldas passaram para Fernanda Melo.')).toBeVisible()
		await expect(linha(page, 'Fernanda Melo')).toContainText('42 processos')
	})

	test('o destino saiu enquanto o diálogo estava aberto: a recusa aparece, e o diálogo fica', async ({
		page,
	}) => {
		await montar(page, 'DESTINO_INVALIDO')

		await linha(page, 'Marina Souza').getByRole('button', { name: 'Redistribuir' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Passar a carteira de Marina Souza' })
		await dialogo.getByLabel('Quem recebe a carteira').selectOption({ label: 'Diego Barros' })
		await dialogo.getByRole('button', { name: 'Passar a carteira' }).click()

		await expect(
			dialogo.getByText('Diego Barros não é mais corretor ativo. Escolha outro corretor.'),
		).toBeVisible()
	})
})
