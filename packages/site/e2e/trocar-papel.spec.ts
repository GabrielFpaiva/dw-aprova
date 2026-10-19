import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 25 (decisão de 12/10): "Trocar papel" em toda linha ativa da equipe (D03.6). O diálogo escolhe o
 * papel e chama `PATCH /equipe/:id/papel`; a linha relida mostra o papel novo. A API é falsa, em
 * `page.route`, e recusa como o `EditarPermissoes` recusaria.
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
	papel: string
	carga: number | null
}

/** Cada GET à API falsa, em ordem (o perfil relido conta para o rebaixamento); `montar` zera. */
let leituras: string[] = []

async function montar(page: Page, pessoas: Pessoa[], recusa?: string) {
	const trocas: { id: string; corpo: unknown }[] = []
	leituras = []
	/** O papel do próprio Gerente, que a API passa a dizer depois que ele se rebaixa. */
	const eu = { papel: 'GERENTE' }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (req.method() === 'GET') leituras.push(caminho)
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Ana Lima', papel: eu.papel })
		// a raiz do corretor não importa aqui: o que se afirma é a saída, o aviso e o histórico
		if (caminho.startsWith('/hub/corretor/')) return responder(route, 500, { error: 'FORA_DO_TESTE' })
		if (caminho === '/hub/dono/visao-geral')
			return responder(route, 200, { equipe: {}, liberacoes: [], desistencias: [], pedidosDoTitular: [] })
		// como a API: quem deixou de ser Gerente não lê mais a equipe
		if (caminho === '/hub/admin/equipe' && eu.papel !== 'GERENTE')
			return responder(route, 403, { error: 'NAO_AUTORIZADO' })
		if (caminho === '/hub/admin/equipe')
			return responder(route, 200, {
				indicadores: {
					corretoresAtivos: 1,
					corretoresSemLeadNaSemana: 0,
					correspondentesAtivos: 0,
					cargaMediaDoCorrespondente: 0,
					convitesPendentes: 0,
					conviteMaisAntigoEm: null,
				},
				contagem: {
					TODOS: pessoas.length,
					CORRETORES: 1,
					CORRESPONDENTES: 0,
					ADMINISTRADORES: 1,
					FINANCEIRO: 0,
					DESATIVADOS: 0,
				},
				pessoas: pessoas.map(p => ({
					...p,
					ultimaAtividadeEm: null,
					situacao: 'ATIVO',
					acoes:
						p.papel === 'CORRETOR'
							? ['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR']
							: ['PERMISSOES', 'DESATIVAR'],
				})),
			})
		const papel = /^\/equipe\/([^/]+)\/papel$/.exec(caminho)
		if (papel && req.method() === 'PATCH') {
			const corpo = req.postDataJSON() as { papel: string }
			trocas.push({ id: papel[1] as string, corpo })
			if (recusa) return responder(route, 409, { error: recusa })
			const p = pessoas.find(x => x.id === papel[1])
			if (p) p.papel = corpo.papel
			if (papel[1] === 'gerente-e2e') eu.papel = corpo.papel
			return responder(route, 200, { id: papel[1], papel: corpo.papel })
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
	return trocas
}

const linha = (page: Page, nome: string) => page.getByRole('row').filter({ hasText: nome })

const equipe = (): Pessoa[] => [
	{ id: 'c1', nome: 'Caio Rocha', email: 'caio@dw.com', papel: 'CORRETOR', carga: 0 },
	{ id: 's1', nome: 'Sérgio Prado', email: 'sergio@dw.com', papel: 'GERENTE', carga: null },
]

test.describe('Hub · trocar o papel de alguém da equipe', () => {
	/**
	 * Spec da 25 (review da #255): o Gerente que se rebaixa já não lê a D03 (daria 403). Relê o perfil, sai
	 * para a raiz do papel novo **substituindo** a entrada (o Voltar não o devolve à D03, que cairia no "sem
	 * permissão") e vê o aviso.
	 */
	test('o Gerente que se rebaixa sai para a raiz do papel novo, com o aviso, e a D03 sai do histórico', async ({
		page,
	}) => {
		await montar(page, [
			...equipe(),
			{ id: 'gerente-e2e', nome: 'Ana Lima', email: 'ana@dw.com', papel: 'GERENTE', carga: null },
		])

		await linha(page, 'Ana Lima').getByRole('button', { name: 'Trocar papel' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Trocar o papel de Ana Lima' })
		await dialogo.getByLabel('Papel').selectOption('CORRETOR')
		const antes = leituras.length
		await dialogo.getByRole('button', { name: 'Trocar papel' }).click()

		await expect(page).toHaveURL(/\/dwhub$/)
		await expect(page.getByText('Agora você usa o Hub como Corretor.')).toBeVisible()
		// o perfil relido diz o papel novo; a D03 não fica na tela com o 403 dela
		expect(leituras.slice(antes)).toContain('/equipe/me')
		// e a D03 não é relida com o papel novo, que daria 403 por baixo da saída (review da #256)
		expect(leituras.slice(antes)).not.toContain('/hub/admin/equipe')
		await expect(linha(page, 'Caio Rocha')).toHaveCount(0)
		// a entrada da D03 foi substituída: o Voltar não leva a ela
		await page.goBack()
		await expect(page).not.toHaveURL(/\/dwhub\/equipe/)
	})

	/** Review da #255: outro Gerente trocou antes; a API recusa o mesmo papel, e a D03 relê e fecha. */
	test('o diálogo velho: a recusa do mesmo papel fecha o diálogo e relê a lista', async ({ page }) => {
		await montar(page, equipe(), 'PAPEL_SEM_MUDANCA')

		await linha(page, 'Caio Rocha').getByRole('button', { name: 'Trocar papel' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Trocar o papel de Caio Rocha' })
		await dialogo.getByLabel('Papel').selectOption('CORRESPONDENTE')
		const antes = leituras.filter(c => c === '/hub/admin/equipe').length
		await dialogo.getByRole('button', { name: 'Trocar papel' }).click()

		await expect(dialogo).toHaveCount(0)
		await expect(
			page.getByText('Caio Rocha já está com esse papel: outra pessoa trocou antes. A lista foi atualizada.'),
		).toBeVisible()
		expect(leituras.filter(c => c === '/hub/admin/equipe').length).toBeGreaterThan(antes)
	})

	test('o corretor sem carteira vira correspondente, e a linha relida diz isso', async ({ page }) => {
		const trocas = await montar(page, equipe())

		await linha(page, 'Caio Rocha').getByRole('button', { name: 'Trocar papel' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Trocar o papel de Caio Rocha' })
		const trocar = dialogo.getByRole('button', { name: 'Trocar papel' })
		await expect(trocar).toBeDisabled()
		await dialogo.getByLabel('Papel').selectOption('CORRESPONDENTE')
		await expect(
			dialogo.getByText('Caio Rocha passa a usar o Hub como Correspondente já no próximo clique.', {
				exact: false,
			}),
		).toBeVisible()
		await trocar.click()

		await expect(dialogo).toHaveCount(0)
		expect(trocas).toEqual([{ id: 'c1', corpo: { papel: 'CORRESPONDENTE' } }])
		await expect(linha(page, 'Caio Rocha')).toContainText('Correspondente')
	})

	test('com carteira, o diálogo diz o que fazer antes e não chama a API', async ({ page }) => {
		const trocas = await montar(page, [{ ...equipe()[0], carga: 12 } as Pessoa, equipe()[1] as Pessoa])

		await linha(page, 'Caio Rocha').getByRole('button', { name: 'Trocar papel' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Trocar o papel de Caio Rocha' })
		await expect(dialogo.getByText('Caio Rocha tem 12 clientes na carteira.', { exact: false })).toBeVisible()
		await expect(dialogo.getByRole('button', { name: 'Trocar papel' })).toBeDisabled()
		await expect(dialogo.getByLabel('Papel')).toBeDisabled()
		expect(trocas).toEqual([])
	})

	test('o último Gerente: a recusa da API aparece, e o diálogo fica', async ({ page }) => {
		await montar(page, equipe(), 'ULTIMO_GERENTE')

		await linha(page, 'Sérgio Prado').getByRole('button', { name: 'Trocar papel' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Trocar o papel de Sérgio Prado' })
		await dialogo.getByLabel('Papel').selectOption('FINANCEIRO')
		await dialogo.getByRole('button', { name: 'Trocar papel' }).click()

		await expect(
			dialogo.getByText('A equipe precisa de pelo menos um Gerente.', { exact: false }),
		).toBeVisible()
	})
})
