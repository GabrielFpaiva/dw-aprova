import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 101 (PR B) · A coluna AÇÕES da B02 tem 230 px. Entre 901 e 1440 px o controle da primeira linha tem que ser
 * alcançável (hoje o ⋯ e o botão da ação principal; antes, o "Encerrar"): ou cabe na região da lista, ou ela rola
 * (como na #235). A prova é a ação: depois de `scrollIntoViewIfNeeded`, `click({ trial: true })` sem `force`
 * passa, e o botão não fica cortado pela região com overflow hidden. As medidas de cada largura saem em anotações
 * do teste. Desde a 125-D3 a lista é a região "Meus leads" e o cartão da tabela dentro dela, sem o painel interno.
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

/** A fila com `quantos` leads, para a página ter de rolar (o cabeçalho preso, 125-D3). */
function filaCom(quantos: number): typeof FILA {
	const [modelo] = FILA.leads
	if (!modelo) throw new Error('a fila de modelo ficou sem lead')
	return {
		contagem: { ...FILA.contagem, TODOS: quantos, NOVO: quantos },
		leads: Array.from({ length: quantos }, (_, i) => ({
			...modelo,
			id: `l${i + 1}`,
			cliente: i === 0 ? modelo.cliente : `Lead de teste ${i + 1}`,
		})),
	}
}

async function abrirB02(page: Page, fila: typeof FILA = FILA) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route => json(route, fila))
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
			// o cartão da tabela, dentro da região da lista, é o que cabe ou rola de lado
			const painel = page.getByRole('region', { name: 'Meus leads' }).locator('.dwhub-lista-da-tela-cartao')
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

/**
 * 125-D3 (C-23, D-14) · O cabeçalho da tabela prende no topo só a partir de 1440 px. `position: sticky` não prende dentro
 * de um ancestral com `overflow` diferente de `visible`/`clip`: a prova é a medida com a página rolada até a 1ª linha
 * passar do topo. A 1440 px o `thead` fica em y=0 e é o que está no ponto (nada o cobre); entre 901 e 1439 px (a 1024)
 * ele não prende: anda com a página, e a região da lista é a que rola de lado.
 */
async function medirOCabecalho(page: Page) {
	// a splash de abertura é uma camada fixa por cima de tudo: com ela na tela, o ponto medido seria dela
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	// a página rola até a 1ª linha passar do topo
	await page.evaluate(() => {
		const linha = document.querySelector('.dwhub-tabela-linha')
		window.scrollTo(0, (linha?.getBoundingClientRect().bottom ?? 0) + window.scrollY + 40)
	})
	await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(0)
	await page.waitForTimeout(150)
	return page.evaluate(() => {
		const cabecalho = document.querySelector('.dwhub-tabela thead')
		const linha = document.querySelector('.dwhub-tabela-linha')
		if (!cabecalho || !linha) throw new Error('sem tabela na tela')
		const caixa = cabecalho.getBoundingClientRect()
		const noPonto = document.elementFromPoint(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2)
		return {
			topo: caixa.top,
			posicao: getComputedStyle(cabecalho).position,
			rolouAte: window.scrollY,
			primeiraLinhaAcima: linha.getBoundingClientRect().bottom <= 0,
			cabecalhoNoPonto: !!noPonto && cabecalho.contains(noPonto),
			noPonto: noPonto ? `${noPonto.tagName.toLowerCase()}.${noPonto.className}` : null,
		}
	})
}

test('a 1440 px o cabeçalho da tabela fica preso no topo ao rolar a página', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await abrirB02(page, filaCom(20))
	const medida = await medirOCabecalho(page)
	testInfo.annotations.push({ type: 'medida', description: JSON.stringify(medida) })
	console.log(`1440px: ${JSON.stringify(medida)}`)
	expect(medida.primeiraLinhaAcima, 'a página rolou até a 1ª linha passar do topo').toBe(true)
	expect(medida.posicao).toBe('sticky')
	expect(medida.topo).toBe(0)
	expect(medida.cabecalhoNoPonto, 'nada cobre o cabeçalho preso').toBe(true)
})

test('a 1024 px o cabeçalho da tabela não prende: anda com a página, e a região é a que rola de lado', async ({
	page,
}, testInfo) => {
	await page.setViewportSize({ width: 1024, height: 900 })
	await abrirB02(page, filaCom(20))
	const medida = await medirOCabecalho(page)
	const regiao = await page
		.getByRole('region', { name: 'Meus leads' })
		.locator('.dwhub-lista-da-tela-cartao')
		.evaluate(el => ({ overflowX: getComputedStyle(el).overflowX }))
	testInfo.annotations.push({ type: 'medida', description: JSON.stringify({ ...medida, ...regiao }) })
	console.log(`1024px: ${JSON.stringify({ ...medida, ...regiao })}`)
	expect(medida.primeiraLinhaAcima, 'a página rolou até a 1ª linha passar do topo').toBe(true)
	expect(medida.posicao).not.toBe('sticky')
	expect(medida.topo).toBeLessThan(0)
	expect(regiao.overflowX).toBe('auto')
})
