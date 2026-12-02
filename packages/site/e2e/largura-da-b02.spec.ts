import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 101 (PR B) · A coluna AÇÕES da B02 tem 230 px. Entre 901 e 1440 px o controle da primeira linha tem que ser
 * alcançável (hoje o ⋯ e o botão da ação principal; antes, o "Encerrar"): ou cabe no painel, ou o painel rola
 * (como na #235). A prova é a ação: depois de `scrollIntoViewIfNeeded`, `click({ trial: true })` sem `force`
 * passa, e o botão não fica cortado pelo painel com overflow hidden. As medidas de cada largura saem em anotações
 * do teste.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const FILA = {
	contagem: {
		TODOS: 1,
		NOVO: 1,
		CONTATO_PENDENTE: 0,
		CONTATO_REALIZADO: 0,
		EM_AVALIACAO: 0,
		RECUPERADO: 0,
		SEM_POSSIBILIDADE: 0,
	},
	leads: [
		{
			id: 'l1',
			clienteId: null,
			cliente: 'Ana Paula Moreira',
			cpf: '•••.318.•••-••',
			motivoDoBloqueio: null,
			esperandoDesdeEm: new Date(Date.now() - 2 * 3_600_000).toISOString(),
			estado: 'NOVO',
			podeLiberar: true,
			podeEncerrar: true,
			proximoContato: 'CONTATO_PENDENTE',
			origem: null,
			observacao: null,
		},
	],
}

async function abrirB02(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route => json(route, FILA))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto('/dwhub/leads')
	await expect(page.locator('.dwhub-tabela-linha').first()).toContainText('Ana Paula Moreira')
}

/**
 * 125-B4 (L-3): o "Encerrar" saiu da linha e mora no menu ⋯, que fecha a linha; ao lado dele fica o botão da ação
 * principal (aqui, o contato do lead NOVO). Os dois, o ⋯ e o botão, têm que estar alcançáveis. A medida do "Encerrar"
 * de antes passa a ser a do ⋯, o controle que o substituiu (D-14, INVALIDA_SE da D3).
 */
const CONTROLES = [
	{ nome: '⋯', rotulo: /^Mais ações para / },
	{ nome: 'ação principal', rotulo: 'Marcar contato pendente' },
] as const

for (const largura of [901, 920, 960, 1024, 1440]) {
	for (const controle of CONTROLES) {
		test(`a ${largura} px o ${controle.nome} da primeira linha é alcançável e não fica cortado pelo painel`, async ({
			page,
		}, testInfo) => {
			await page.setViewportSize({ width: largura, height: 1000 })
			await abrirB02(page)
			const painel = page.getByRole('region', { name: 'Fila de leads' })
			const alvo = page.locator('.dwhub-tabela-linha').first().getByRole('button', { name: controle.rotulo })
			await expect(alvo).toBeVisible()

			const medida = await painel.evaluate(el => {
				const cs = getComputedStyle(el)
				return {
					scrollWidth: el.scrollWidth,
					clientWidth: el.clientWidth,
					overflowX: cs.overflowX,
					direita: el.getBoundingClientRect().right,
				}
			})
			const caixa = await alvo.boundingBox()
			const nota = `${largura}px: ${controle.nome}.direita=${caixa ? Math.round(caixa.x + caixa.width) : '?'} painel.direita=${Math.round(medida.direita)} painel.scrollWidth=${medida.scrollWidth} clientWidth=${medida.clientWidth} overflow-x=${medida.overflowX}`
			testInfo.annotations.push({ type: 'medida', description: nota })
			console.log(nota)

			// Antes de rolar por código: `overflow: hidden` rola por `scrollIntoView`, mas a pessoa não rola. O controle
			// precisa caber no painel, ou o painel precisa rolar de verdade (overflow-x auto/scroll).
			const cabe = !!caixa && caixa.x + caixa.width <= medida.direita + 0.5
			const rola =
				medida.scrollWidth > medida.clientWidth &&
				(medida.overflowX === 'auto' || medida.overflowX === 'scroll')
			expect(cabe || rola, `cortado pelo painel: ${nota}`).toBe(true)

			await alvo.scrollIntoViewIfNeeded()
			await alvo.click({ trial: true, timeout: 3_000 })
		})
	}
}
