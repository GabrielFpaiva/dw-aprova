import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 73 · Metas e desempenho dos corretores (decisão 12 da supertask de 29/09). O Gerente abre o
 * painel pelo menu do avatar, troca o mês e define a meta de um corretor.
 *
 * `packages/api` não roda aqui: a API falsa guarda o que o `PUT /metas/:corretorId/:mes` recebeu e o
 * devolve na leitura seguinte, como `DefinirMeta` e `DesempenhoDosCorretores` fariam. As somas, o corte
 * do mês e a regra do mês encerrado estão nos testes da API.
 */

const API = 'http://localhost:3101'
const GERENTE = { id: 'gerente-e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }
const MARINA = '00000000-0000-4000-8000-000000000731'
const DIEGO = '00000000-0000-4000-8000-000000000732'
/** Saiu depois de ganhar meta no mês: aparece por ela, e só perde a meta. */
const PAULO = '00000000-0000-4000-8000-000000000733'
/** A primeira visita a uma rota a compila no `next dev`: a troca de tela espera mais. */
const COMPILACAO = 30_000

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

interface Estado {
	metas: Record<string, number>
	/** Desativado em outra aba depois de a tela ler: o `PUT` recusa, a leitura seguinte já sabe. */
	diegoSaiu?: boolean
	leituras: string[]
	puts: { caminho: string; corpo: unknown }[]
}

function leitura(e: Estado, mes: string) {
	const meta = (id: string) => e.metas[`${id}/${mes}`] ?? null
	const corretores = [
		{
			id: MARINA,
			nome: 'Marina Souza',
			ativo: true,
			meta: meta(MARINA),
			vendas: 3,
			vgv: '535000.50',
			comissao: '17525.03',
			vendasSemComissao: 1,
		},
		{
			id: DIEGO,
			nome: 'Diego Barros',
			ativo: !e.diegoSaiu,
			meta: meta(DIEGO),
			vendas: 0,
			vgv: '0.00',
			comissao: '0.00',
			vendasSemComissao: 0,
		},
	]
	if (meta(PAULO) !== null)
		corretores.push({
			id: PAULO,
			nome: 'Paulo Nunes',
			ativo: false,
			meta: meta(PAULO),
			vendas: 0,
			vgv: '0.00',
			comissao: '0.00',
			vendasSemComissao: 0,
		})
	return {
		mes,
		totais: {
			meta: corretores.reduce((t, c) => t + (c.meta ?? 0), 0),
			vendas: 3,
			vgv: '535000.50',
			comissao: '17525.03',
			vendasSemComissao: 1,
		},
		corretores,
	}
}

async function entrar(page: Page, metas: Record<string, number> = {}) {
	const estado: Estado = { metas, leituras: [], puts: [] }
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const url = new URL(req.url())
		if (url.pathname === '/equipe/me') return responder(route, 200, GERENTE)
		if (url.pathname === '/hub/gerente/desempenho') {
			const mes = url.searchParams.get('mes') ?? ''
			estado.leituras.push(mes)
			return responder(route, 200, leitura(estado, mes))
		}
		const meta = url.pathname.match(/^\/metas\/([^/]+)\/(\d{4}-\d{2})$/)
		if (meta && req.method() === 'PUT') {
			const corpo = req.postDataJSON() as { quantidade: number | null }
			estado.puts.push({ caminho: url.pathname, corpo })
			if (estado.diegoSaiu && meta[1] === DIEGO && corpo.quantidade !== null)
				return responder(route, 409, { error: 'CORRETOR_INATIVO' })
			const chave = `${meta[1]}/${meta[2]}`
			if (corpo.quantidade === null) delete estado.metas[chave]
			else estado.metas[chave] = corpo.quantidade
			return responder(route, 200, { corretorId: meta[1], mes: meta[2], quantidade: corpo.quantidade })
		}
		// a visão geral e o resto do Hub: vazio basta para chegar ao menu
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: COMPILACAO })
	return estado
}

const mesAtual = () => {
	const local = new Date(Date.now() - 3 * 60 * 60 * 1000)
	return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}`
}

test.describe('Metas e desempenho (task 73)', () => {
	test('o Gerente lê o mês corrente e define a meta de um corretor', async ({ page }) => {
		const estado = await entrar(page)
		await page.goto('/dwhub/desempenho')

		await expect(page.getByRole('heading', { name: 'Metas e desempenho' })).toBeVisible({
			timeout: COMPILACAO,
		})
		await expect(page.getByText('R$ 535.000,50').first()).toBeVisible()
		await expect(page.getByText('R$ 17.525,03 · 1 sem percentual')).toBeVisible()
		await expect(page.getByText('3 · sem meta')).toBeVisible()
		expect(estado.leituras.at(-1)).toBe(mesAtual())

		const linha = page.getByRole('row').filter({ hasText: 'Marina Souza' })
		await linha.getByRole('button', { name: 'Definir meta' }).click()
		const dialogo = page.getByRole('dialog')
		await dialogo.getByLabel('Vendas no mês').fill('1000')
		await expect(dialogo.getByText('A meta vai de 1 a 999 vendas.')).toBeVisible()
		await expect(dialogo.getByRole('button', { name: 'Salvar meta' })).toBeDisabled()

		await dialogo.getByLabel('Vendas no mês').fill('4')
		await dialogo.getByRole('button', { name: 'Salvar meta' }).click()
		await expect(dialogo).toHaveCount(0)
		expect(estado.puts.at(-1)).toEqual({
			caminho: `/metas/${MARINA}/${mesAtual()}`,
			corpo: { quantidade: 4 },
		})
		await expect(page.getByText('3 de 4 · 75%')).toBeVisible()
		await expect(page.getByText('meta da equipe: 4 vendas')).toBeVisible()

		// vazio tira a meta
		await linha.getByRole('button', { name: 'Definir meta' }).click()
		await page.getByRole('dialog').getByLabel('Vendas no mês').fill('')
		await page.getByRole('dialog').getByRole('button', { name: 'Tirar a meta' }).click()
		await expect(page.getByText('3 · sem meta')).toBeVisible()
		expect(estado.puts.at(-1)?.corpo).toEqual({ quantidade: null })
	})

	/** Review da #193: a meta de quem saiu somava na da equipe sem nenhuma ação na tela. */
	test('o desativado com meta no mês só pode perdê-la', async ({ page }) => {
		const estado = await entrar(page, { [`${PAULO}/${mesAtual()}`]: 3 })
		await page.goto('/dwhub/desempenho')
		await expect(page.getByText('meta da equipe: 3 vendas')).toBeVisible({ timeout: COMPILACAO })

		const linha = page.getByRole('row').filter({ hasText: 'Paulo Nunes' })
		await expect(linha.getByText('Desativado')).toBeVisible()
		await expect(linha.getByRole('button', { name: 'Definir meta' })).toHaveCount(0)
		await linha.getByRole('button', { name: 'Tirar a meta' }).click()
		await page.getByRole('dialog').getByRole('button', { name: 'Tirar a meta' }).click()

		await expect(page.getByRole('dialog')).toHaveCount(0)
		expect(estado.puts.at(-1)).toEqual({
			caminho: `/metas/${PAULO}/${mesAtual()}`,
			corpo: { quantidade: null },
		})
		await expect(page.getByText('Paulo Nunes')).toHaveCount(0)
		await expect(page.getByText('nenhuma meta definida')).toBeVisible()
	})

	/** Review da #193: a recusa que diz que a tela está velha relê a lista, e a linha mostra o porquê. */
	test('o corretor que saiu com o diálogo aberto: a recusa relê e a linha diz "Desativado"', async ({
		page,
	}) => {
		const estado = await entrar(page)
		await page.goto('/dwhub/desempenho')
		const linha = page.getByRole('row').filter({ hasText: 'Diego Barros' })
		await linha.getByRole('button', { name: 'Definir meta' }).click({ timeout: COMPILACAO })
		estado.diegoSaiu = true
		const dialogo = page.getByRole('dialog')
		await dialogo.getByLabel('Vendas no mês').fill('2')
		await dialogo.getByRole('button', { name: 'Salvar meta' }).click()

		await expect(dialogo.getByText('Este corretor foi desativado e não recebe meta nova.')).toBeVisible()
		await expect(linha.getByText('Desativado')).toBeVisible()
	})

	test('o mês que já acabou se lê, mas não oferece "Definir meta"', async ({ page }) => {
		const estado = await entrar(page)
		await page.goto('/dwhub/desempenho')
		await expect(page.getByRole('heading', { name: 'Metas e desempenho' })).toBeVisible({
			timeout: COMPILACAO,
		})

		await page.getByRole('button', { name: 'Escolher o mês' }).click()
		await page.getByRole('option').nth(2).click()
		await expect(page).toHaveURL(/mes=\d{4}-\d{2}/)
		await expect(page.getByRole('button', { name: 'Definir meta' })).toHaveCount(0)
		expect(estado.leituras.at(-1)).not.toBe(mesAtual())
	})

	test('o menu do avatar do Gerente leva ao painel', async ({ page }) => {
		await entrar(page)
		await page.getByRole('button', { name: 'Perfil' }).click()
		await page.getByRole('link', { name: 'Metas e desempenho' }).click()
		await expect(page).toHaveURL(/\/dwhub\/desempenho/, { timeout: COMPILACAO })
	})
})
