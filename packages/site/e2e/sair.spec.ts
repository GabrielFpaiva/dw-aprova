import { expect, type Page, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Sair do Hub pelo menu de perfil da navbar (`components/hub/MenuDePerfil.tsx`).
 *
 * O bug que originou estes testes: as telas do administrador e do correspondente usam a
 * `C · Navbar`, cujo controle de perfil era um `<button>` sem `onClick` — a seta prometia um
 * menu que não existia, e o único `signOut` de botão vivia na `PortaProvisoria`, que some
 * assim que o papel tem tela própria. Resultado: entrando como administrador (hoje `GERENTE`) ou
 * `CORRESPONDENTE` não havia como encerrar a sessão sem limpar o `localStorage` na mão.
 *
 * `packages/api` não roda neste ambiente, então tanto `GET /equipe/me` (que decide qual tela a
 * raiz do Hub renderiza) quanto a leitura da própria tela são mockados. **A leitura da tela
 * precisa ser mockada**: sem ela a `EstadoDaTela` desenha a navbar a partir de um objeto
 * próprio, e não dos props que a tela carregada monta — um teste contra o estado de erro
 * passaria verde com a tela real errada. Foi exatamente o que aconteceu na primeira versão
 * deste arquivo, que escondeu o `perfilRotulo` não chegando à C01.
 */

const PERFIL_GERENTE = { id: 'admin-e2e', nome: 'Ana Lima', papel: 'GERENTE' }
const PERFIL_CORRESPONDENTE = { id: 'corresp-e2e', nome: 'Bruno Sales', papel: 'CORRESPONDENTE' }

/** O que `GET /hub/gerente/visao-geral` devolve (D01, fase 2D): a raiz do Hub do Gerente. */
const VISAO_GERAL_GERENTE = {
	equipe: { corretoresAtivos: 0, correspondentesAtivos: 0, convitesPendentes: 0 },
	liberacoes: [],
	desistencias: [],
	pedidosDoTitular: [],
}

const VISAO_GERAL_CORRESPONDENTE = {
	total: 0,
	indicadores: {
		esperamVoce: { simular: 0, enviar: 0 },
		emAnalise: { total: 0, maisAntigoDesdeEm: null },
		pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
	},
	processos: [],
}

function json(page: Page, caminho: string | RegExp, corpo: unknown) {
	return page.route(caminho, route =>
		route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) }),
	)
}

async function entrarNoHub(page: Page, perfil: typeof PERFIL_GERENTE) {
	const gerente = perfil.papel === 'GERENTE'
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await json(page, '**/equipe/me', perfil)
	await json(
		page,
		gerente ? '**/hub/dono/visao-geral' : '**/hub/correspondente/visao-geral',
		gerente ? VISAO_GERAL_GERENTE : VISAO_GERAL_CORRESPONDENTE,
	)

	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	// a tela carregada, não o "Carregando…" — é o que dá sentido às asserções abaixo
	await expect(page.locator('.dwhub-estado')).toHaveCount(0)
}

/** `signOut()` faz `POST .../auth/v1/logout`; sem mock a chamada sai para um domínio inexistente. */
function mockLogout(page: Page) {
	return page.route(/\/auth\/v1\/logout/, route => route.fulfill({ status: 204, body: '' }))
}

const itemSair = (page: Page) => page.getByRole('button', { name: 'Sair' })

function temSessaoGravada(page: Page) {
	return page.evaluate(() =>
		Object.keys(localStorage).some(k => k.startsWith('sb-') && k.includes('auth-token')),
	)
}

test.describe('Sair do Hub pelo menu de perfil', () => {
	test('o menu começa fechado e abre no clique do avatar', async ({ page }) => {
		await entrarNoHub(page, PERFIL_GERENTE)

		const perfil = page.locator('[data-slot="perfil"]')
		await expect(perfil).toHaveAttribute('aria-expanded', 'false')
		await expect(itemSair(page)).toHaveCount(0)

		await perfil.click()

		await expect(perfil).toHaveAttribute('aria-expanded', 'true')
		await expect(itemSair(page)).toBeVisible()
	})

	test('Sair encerra a sessão e volta para o login', async ({ page }) => {
		await entrarNoHub(page, PERFIL_GERENTE)
		await mockLogout(page)
		expect(await temSessaoGravada(page)).toBe(true)

		await page.locator('[data-slot="perfil"]').click()
		await itemSair(page).click()

		await expect(page).toHaveURL(/\/dwhub\/login/)
		expect(await temSessaoGravada(page)).toBe(false)
	})

	/**
	 * `sair()` usa `location.replace` justamente para isto: com `location.href`, o Voltar traz a
	 * tela protegida de volta — e o bfcache a restaura inteira, com o nome e os dados de quem
	 * acabou de sair, sem rodar nenhum `useEffect` que pudesse expulsar a pessoa.
	 */
	test('depois de sair, o Voltar não traz o Hub de volta', async ({ page }) => {
		await entrarNoHub(page, PERFIL_GERENTE)
		await mockLogout(page)

		await page.locator('[data-slot="perfil"]').click()
		await itemSair(page).click()
		await expect(page).toHaveURL(/\/dwhub\/login/)

		await page.goBack()

		await expect(page).not.toHaveURL(/\/dwhub$/)
	})

	test('Esc fecha o menu, devolve o foco ao avatar e não encerra a sessão', async ({ page }) => {
		await entrarNoHub(page, PERFIL_GERENTE)

		const perfil = page.locator('[data-slot="perfil"]')
		await perfil.click()
		await expect(itemSair(page)).toBeVisible()

		await page.keyboard.press('Escape')

		await expect(itemSair(page)).toHaveCount(0)
		await expect(perfil).toBeFocused()
		await expect(page).toHaveURL(/\/dwhub$/)
		expect(await temSessaoGravada(page)).toBe(true)
	})

	test('um clique fora fecha o menu', async ({ page }) => {
		await entrarNoHub(page, PERFIL_GERENTE)

		await page.locator('[data-slot="perfil"]').click()
		await expect(itemSair(page)).toBeVisible()

		// o canto superior esquerdo do quadro da tela: os 24px de padding, fora da navbar e de
		// qualquer conteúdo. Coordenada relativa ao elemento, não ao viewport.
		await page.locator('.dwhub-tela').click({ position: { x: 6, y: 6 } })

		await expect(itemSair(page)).toHaveCount(0)
	})

	/**
	 * O correspondente chega à C06 pelo avatar (`perfilHref`, ver `Navbar.tsx`). Com o menu no
	 * lugar do link, esse caminho vira um item — e o "Sair" passa a existir também para ele,
	 * que antes só tinha o link para a disponibilidade.
	 */
	test('o correspondente tem "Minha disponibilidade" e "Sair" no mesmo menu', async ({ page }) => {
		await entrarNoHub(page, PERFIL_CORRESPONDENTE)

		await page.locator('[data-slot="perfil"]').click()

		await expect(page.getByRole('link', { name: 'Minha disponibilidade' })).toHaveAttribute(
			'href',
			'/dwhub/disponibilidade',
		)
		await expect(itemSair(page)).toBeVisible()
	})

	/**
	 * D02: o que não é tarefa do dia fica no menu do avatar do Gerente, na ordem do pen, mais o
	 * Financeiro (task 69, `menuDoPerfil.ts`), as Metas e desempenho (task 73) e o Meu perfil (task 92), que o
	 * pen ainda não desenha. A task 124 pôs o Meu perfil no alto e tirou os alertas (moram no Meu perfil). A 73 entrou na `main` sem atualizar este spec (review da #197; o CI não roda e2e),
	 * e a 92 também quase (review da #221).
	 */
	test('o Gerente tem o Meu perfil e, no grupo Imobiliária, auditoria, financeiro, metas e pedidos', async ({
		page,
	}) => {
		await entrarNoHub(page, PERFIL_GERENTE)

		await page.locator('[data-slot="perfil"]').click()

		// task 124: o "Meu perfil" em destaque no alto; os alertas por e-mail moram no Meu perfil, e as Configurações
		// são a engrenagem da navbar
		await expect(page.locator('.dwhub-perfil-menu a')).toHaveText([
			'Meu perfil',
			'Auditoria',
			'Financeiro',
			'Metas e desempenho',
			'Pedidos do titular',
		])
		await expect(itemSair(page)).toBeVisible()
	})
})
