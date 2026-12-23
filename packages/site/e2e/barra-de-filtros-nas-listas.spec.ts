import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * 125-A3c · A barra de filtros nas telas de leads (A02 do Gerente, B02 do corretor), com clique de mouse de verdade
 * (`locator.click()`, nunca `force` nem `dispatchEvent`): abrir o "Filtrar (n)" e escolher no painel, ver o chip, tirar
 * o chip, "Limpar tudo", a folha de baixo a 390, o "N de M" que muda com a busca, o "Ver N leads" do rodapé, o "digitar
 * e limpar em menos de 300 ms" (C-8) e o encaixe a 1440, 1024, 901 e 390. A A4c acrescenta as outras telas.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`). `CAPTURAS_DA_BARRA=<pasta>` grava os prints e as
 * medidas do encaixe (a prova da frente, fora do repo); sem ela o spec não escreve nada.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const horasAtras = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString()

async function entrarComo(page: Page, papel: 'GERENTE' | 'CORRETOR', nome: string) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route => json(route, { id: 'e2e', nome, papel }))
	await page.route(/\/hub\/(dono|gerente|corretor)\/visao-geral$/, route =>
		route.fulfill({ status: 500, body: '' }),
	)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
}

/**
 * O clique de mouse de verdade em um controle, com a prova do L-374: a caixa dele é visível e tem tamanho, o elemento
 * no centro dela (`elementFromPoint`) é ele ou um filho, e só então o clique pelo ponteiro, que espera o elemento
 * receber o evento. "Outro elemento recebe o clique" é achado, e a mensagem diz qual estava por cima.
 */
async function clicar(alvo: Locator) {
	await expect(alvo).toBeVisible()
	await alvo.scrollIntoViewIfNeeded()
	const caixa = await alvo.boundingBox()
	expect(caixa && caixa.width > 0 && caixa.height > 0, 'a caixa do controle tem tamanho').toBe(true)
	// a abertura do Hub (a splash) cobre a tela por um instante: espera ela sair, e o que cobrir sem sair é achado
	await expect
		.poll(
			() =>
				alvo.evaluate(el => {
					const r = el.getBoundingClientRect()
					const topo = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
					if (topo && (topo === el || el.contains(topo))) return null
					return topo ? `${topo.tagName.toLowerCase()}.${String(topo.className)}` : 'nada (fora da janela)'
				}),
			{ message: 'o que está por cima do centro do controle', timeout: 20_000 },
		)
		.toBeNull()
	await alvo.click()
}

const linhas = (page: Page) => page.locator('.dwhub-tabela-linha')
const barra = (page: Page) => page.locator('[data-slot="barra-de-filtros"]')
const filtrar = (page: Page) => page.locator('[data-slot="filtrar"]')
const painel = (page: Page) => page.getByRole('dialog', { name: 'Filtros' })
const chips = (page: Page) => page.getByRole('button', { name: /^Tirar o filtro/ })
const limparTudo = (page: Page) => barra(page).locator('[data-slot="limpar-tudo"]')
const busca = (page: Page, rotulo: string) => page.getByRole('searchbox', { name: rotulo })
/** O "N de M leads" da barra: o `<p>` inteiro, e não só o número em negrito. */
const totalDaBarra = (page: Page, texto: string) => page.getByText(texto, { exact: true })

/** A opção de um grupo do painel ("Triagem", "Atribuição"…): a mesma palavra se repete entre os grupos. */
const opcao = (page: Page, grupo: string, rotulo: string) =>
	painel(page).getByRole('group', { name: grupo }).locator('label', { hasText: rotulo })

/** Pausa o relógio da página aqui: o que está agendado só roda quando o teste o fizer avançar (`runFor`). */
async function pararORelogio(page: Page) {
	const agora = await page.evaluate(() => Date.now())
	await page.clock.pauseAt(agora + 1_000)
}

test.describe.configure({ timeout: 90_000 })

// --- A02 · Leads para recuperar, do Gerente -------------------------------------------------------------------

const lead = (id: string, cliente: string, estado: string, extra: object = {}) => ({
	id,
	clienteId: null,
	cliente,
	cpf: null,
	corretor: null,
	corretorId: null,
	motivoDoBloqueio: null,
	esperandoDesdeEm: horasAtras(5),
	estado,
	vencendoOPrazo: false,
	origem: null,
	envio: null,
	podeEnviar: true,
	telefone: null,
	triagem: null,
	triagemDescricao: null,
	triagemDelegadaA: null,
	...extra,
})

const LEADS_DO_GERENTE = [
	lead('g1', 'Ana Souza', 'NOVO'),
	lead('g2', 'Ana Lima', 'NOVO'),
	lead('g3', 'Bruno Dias', 'NOVO', { triagem: 'NOME_SUJO' }),
	lead('g4', 'Carla Nunes', 'NOVO'),
	lead('g5', 'Diego Reis', 'NOVO'),
	lead('g6', 'Elisa Prado', 'CONTATO_PENDENTE'),
	lead('g7', 'Fabio Mota', 'CONTATO_PENDENTE'),
	lead('g8', 'Gil Santos', 'CONTATO_PENDENTE'),
	lead('g9', 'Hugo Leal', 'CONTATO_PENDENTE'),
]

/** Fixa por aba, e não calculada da busca: o "M" do "N de M" é a contagem da aba, que a busca não muda. */
const CONTAGEM_DO_GERENTE = {
	TODOS: 9,
	NOVO: 5,
	CONTATO_PENDENTE: 4,
	CONTATO_REALIZADO: 0,
	EM_AVALIACAO: 0,
	RECUPERADO: 0,
}

/**
 * Responde a A02 como a API: `estado`, `triagem` e `busca` recortam a lista, e `pagina.total` é o do recorte. O
 * `recorte` devolve o que a API aplicou, com origem, crédito e ordem: sem eles a tela não oferece essas dimensões.
 * Devolve a consulta de cada pedido, na ordem. `totais` troca o "N de M" que a lista dá (o do recorte e o da aba
 * aberta) por números de 3 dígitos, para a barra mais larga que a prova precisa.
 */
async function filaDoGerente(page: Page, totais?: { total: number; daAba: number }) {
	const pedidos: string[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(url.search)
		const parametro = (chave: string) => url.searchParams.get(chave)
		const estado = parametro('estado')
		const texto = (parametro('busca') ?? '').toLowerCase()
		const triagem = parametro('triagem')
		const leads = LEADS_DO_GERENTE.filter(
			l =>
				(!estado || l.estado === estado) &&
				(!texto || l.cliente.toLowerCase().includes(texto)) &&
				(!triagem || (triagem === 'NAO_TRIADO' ? !l.triagem : l.triagem === triagem)),
		)
		return json(route, {
			indicadores: {
				naFila: 9,
				novosNaSemana: 5,
				contatoPendente: 4,
				vencendoOPrazo: 0,
				recuperadosNoMes: 0,
				recuperadosSobreContatados: 0,
			},
			prazoDeContatoDias: 2,
			contagem: totais ? { ...CONTAGEM_DO_GERENTE, [estado ?? 'TODOS']: totais.daAba } : CONTAGEM_DO_GERENTE,
			pagina: {
				atual: Number(parametro('pagina') ?? 1),
				porPagina: 20,
				total: totais?.total ?? leads.length,
			},
			corretores: [],
			correspondentes: [],
			paraEnviar: [],
			leads,
			agora: new Date().toISOString(),
			recorte: {
				triagem,
				atribuicao: parametro('atribuicao'),
				origem: parametro('origem'),
				credito: parametro('credito'),
				ordem: parametro('ordem') ?? 'RECENTES',
			},
		})
	})
	return pedidos
}

const entrarComoGerente = (page: Page) => entrarComo(page, 'GERENTE', 'Gabriel Paiva')

const BUSCA_DA_A02 = 'Buscar por nome ou CPF'

test.describe('A02', () => {
	test('abrir o "Filtrar (n)", escolher no painel, ver o chip, tirar o chip e "Limpar tudo"', async ({
		page,
	}) => {
		await entrarComoGerente(page)
		await filaDoGerente(page)
		await page.goto('/dwhub/leads/lista?estado=NOVO')
		await expect(linhas(page)).toHaveCount(5)
		// o que deve estar na barra, antes de afirmar o que não está
		await expect(filtrar(page)).toBeVisible()
		await expect(chips(page)).toHaveCount(0)
		await expect(limparTudo(page)).toHaveCount(0)

		await clicar(filtrar(page))
		await expect(filtrar(page)).toHaveAttribute('aria-expanded', 'true')
		await expect(painel(page)).toBeVisible()
		const verTodos = painel(page).getByRole('button', { name: /^Ver / })
		await expect(verTodos).toHaveText('Ver 5 leads')

		await clicar(opcao(page, 'Triagem', 'Não triado'))
		await expect(page.getByRole('radio', { name: 'Não triado' })).toBeChecked()
		await expect(page).toHaveURL(/estado=NOVO/)
		await expect.poll(() => new URL(page.url()).searchParams.get('triagem')).toBe('NAO_TRIADO')
		// o rodapé da folha diz o total da tela, na unidade dela, no singular quando é um só
		await expect(verTodos).toHaveText('Ver 4 leads')
		await clicar(opcao(page, 'Triagem', 'Com restrição'))
		await expect(verTodos).toHaveText('Ver 1 lead')
		await clicar(opcao(page, 'Triagem', 'Não triado'))
		await expect(verTodos).toHaveText('Ver 4 leads')

		await clicar(opcao(page, 'Atribuição', 'Sem corretor'))
		await expect.poll(() => new URL(page.url()).searchParams.get('atribuicao')).toBe('SEM_CORRETOR')

		await clicar(verTodos)
		await expect(painel(page)).toHaveCount(0)
		await expect(filtrar(page)).toHaveAttribute('aria-expanded', 'false')
		await expect(filtrar(page)).toBeFocused()
		await expect(filtrar(page)).toContainText('Filtrar (2)')
		await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Tirar o filtro Atribuição: Sem corretor' })).toBeVisible()
		await expect(linhas(page)).toHaveCount(4)

		// o ✕ do chip tira só aquele filtro, da URL e do botão
		await clicar(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' }))
		await expect(chips(page)).toHaveCount(1)
		await expect(filtrar(page)).toContainText('Filtrar (1)')
		await expect.poll(() => new URL(page.url()).searchParams.get('triagem')).toBeNull()
		expect(new URL(page.url()).searchParams.get('atribuicao')).toBe('SEM_CORRETOR')

		// "Limpar tudo" tira o que sobrou e a busca; a aba fica
		await clicar(page.getByRole('searchbox', { name: BUSCA_DA_A02 }).first())
		await busca(page, BUSCA_DA_A02).fill('Ana')
		await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe('Ana')
		await clicar(limparTudo(page))
		await expect(chips(page)).toHaveCount(0)
		await expect(busca(page, BUSCA_DA_A02)).toHaveValue('')
		await expect.poll(() => new URL(page.url()).search).toBe('?estado=NOVO')
		await expect(filtrar(page)).not.toContainText('(')
		await expect(linhas(page)).toHaveCount(5)
		await expect(limparTudo(page)).toHaveCount(0)
	})

	test('a 390 o painel é a folha de baixo, e o rodapé diz "Ver N leads"', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await entrarComoGerente(page)
		await filaDoGerente(page)
		await page.goto('/dwhub/leads/lista?estado=NOVO')
		await expect(linhas(page)).toHaveCount(5)
		// no celular o botão diz "Filtros": o rótulo estreito é o que se vê
		await expect(filtrar(page).getByText('Filtros', { exact: true })).toBeVisible()
		await expect(filtrar(page).getByText('Filtrar', { exact: true })).toBeHidden()

		await clicar(filtrar(page))
		await expect(painel(page)).toBeVisible()
		// a folha de baixo: a largura da janela, colada no pé dela
		await expect
			.poll(async () => {
				const caixa = await painel(page).boundingBox()
				const janela = page.viewportSize()
				if (!caixa || !janela) return null
				return {
					colada: Math.abs(caixa.y + caixa.height - janela.height) <= 1,
					larga: Math.abs(caixa.width - janela.width) <= 1,
					naEsquerda: Math.abs(caixa.x) <= 1,
				}
			})
			.toEqual({ colada: true, larga: true, naEsquerda: true })

		await clicar(opcao(page, 'Triagem', 'Não triado'))
		await expect(painel(page).getByRole('button', { name: /^Ver / })).toHaveText('Ver 4 leads')
		await clicar(painel(page).getByRole('button', { name: /^Ver / }))
		await expect(painel(page)).toHaveCount(0)
		await expect(filtrar(page).getByText('Filtros (1)', { exact: true })).toBeVisible()
		await expect(chips(page)).toHaveCount(1)
		await expect(linhas(page)).toHaveCount(4)
	})

	test('Limpar tudo em menos de 300 ms deixa o campo vazio e a URL sem a busca velha', async ({ page }) => {
		await page.clock.install()
		await entrarComoGerente(page)
		const pedidos = await filaDoGerente(page)
		await page.goto('/dwhub/leads/lista')
		await expect(linhas(page)).toHaveCount(9)
		const campo = busca(page, BUSCA_DA_A02)

		// a splash sai por um timer: o clique no campo espera por ela antes de o relógio parar
		await clicar(campo)
		// o relógio parado: a espera de 300 ms da busca está agendada e não correu
		await pararORelogio(page)
		await campo.fill('Ana')
		await expect(campo).toHaveValue('Ana')
		expect(new URL(page.url()).searchParams.get('busca')).toBeNull()
		await expect(limparTudo(page)).toBeVisible()

		await clicar(limparTudo(page))
		await expect(campo).toHaveValue('')
		await expect(limparTudo(page)).toHaveCount(0)
		expect(new URL(page.url()).search).toBe('')

		// os 300 ms (e mais) passam: o texto velho não chega à URL nem à API, e o campo segue vazio
		await page.clock.runFor(1_000)
		await expect(campo).toHaveValue('')
		expect(new URL(page.url()).search).toBe('')
		expect(pedidos.filter(p => p.includes('busca='))).toEqual([])
		await expect(linhas(page)).toHaveCount(9)
	})

	// o par de controle da ausência acima: a mesma montagem, com o texto que fica, avançada pelo mesmo `runFor`
	test('o texto que fica chega à API depois do mesmo atraso', async ({ page }) => {
		await page.clock.install()
		await entrarComoGerente(page)
		const pedidos = await filaDoGerente(page)
		await page.goto('/dwhub/leads/lista')
		await expect(linhas(page)).toHaveCount(9)
		const campo = busca(page, BUSCA_DA_A02)

		await clicar(campo)
		await pararORelogio(page)
		await campo.fill('Ana')
		await expect(campo).toHaveValue('Ana')
		expect(new URL(page.url()).searchParams.get('busca')).toBeNull()
		expect(pedidos.filter(p => p.includes('busca='))).toEqual([])

		await page.clock.runFor(1_000)
		await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe('Ana')
		await expect.poll(() => pedidos.some(p => p.includes('busca=Ana'))).toBe(true)
		await expect(campo).toHaveValue('Ana')
		await expect(linhas(page)).toHaveCount(2)
	})

	test('escolher um filtro logo depois do "Limpar tudo": a escolha fica', async ({ page }) => {
		await page.clock.install()
		await entrarComoGerente(page)
		await filaDoGerente(page)
		await page.goto('/dwhub/leads/lista')
		await expect(linhas(page)).toHaveCount(9)
		const campo = busca(page, BUSCA_DA_A02)

		await clicar(campo)
		await pararORelogio(page)
		await campo.fill('Ana')
		await expect(limparTudo(page)).toBeVisible()
		await clicar(limparTudo(page))
		await expect(campo).toHaveValue('')

		// a escolha vem com a espera de 300 ms ainda por correr, e os 300 ms passam logo depois do clique, antes de a URL
		// nova chegar: uma troca atrasada que lesse a URL velha a apagaria
		await clicar(filtrar(page))
		await clicar(opcao(page, 'Triagem', 'Não triado'))
		await page.clock.runFor(1_000)
		await expect.poll(() => new URL(page.url()).searchParams.get('triagem')).toBe('NAO_TRIADO')
		expect(new URL(page.url()).searchParams.get('busca')).toBeNull()
		await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()
		await expect(opcao(page, 'Triagem', 'Não triado').getByRole('radio')).toBeChecked()
	})

	test('a leitura que falha mantém o chip para desfazer', async ({ page }) => {
		await entrarComoGerente(page)
		const pedidos: string[] = []
		await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
			pedidos.push(new URL(route.request().url()).search)
			return route.fulfill({ status: 500, body: '' })
		})
		await page.goto('/dwhub/leads/lista?triagem=NAO_TRIADO')

		// o erro de sempre e, acima dele, a barra com o chip do filtro que a URL escolheu
		await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
		await expect(barra(page)).toBeVisible()
		await expect(filtrar(page)).toContainText('Filtrar (1)')
		const chip = page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })
		await expect(chip).toBeVisible()

		await clicar(filtrar(page))
		await expect(painel(page)).toContainText('Não foi possível contar')
		await expect(painel(page).getByRole('button', { name: /^Ver / })).toHaveText('Ver leads')
		await clicar(painel(page).getByRole('button', { name: 'Fechar os filtros' }))
		await expect(painel(page)).toHaveCount(0)

		// o ✕ do chip relê, sem o filtro
		const antes = pedidos.length
		await clicar(chip)
		await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
		await expect.poll(() => pedidos.length).toBeGreaterThan(antes)
		expect(pedidos.at(-1)).not.toContain('triagem')
		await expect(chips(page)).toHaveCount(0)
		// a barra segue à vista com a leitura ainda falhando
		await expect(filtrar(page)).toBeVisible()
	})

	/**
	 * A ordem trocada é a que pode ter causado a falha: o botão da ordem fica montado na tela da falha e o foco fica nele,
	 * em vez de cair no `body`. E a ordem se desfaz dali.
	 */
	test('A02 a ordem trocada que falha mantém o foco no botão da ordem', async ({ page }) => {
		await entrarComoGerente(page)
		await filaDoGerente(page)
		// a leitura com `ordem=ANTIGOS` falha; as outras seguem para a fila de cima
		await page.route(/\/hub\/dono\/leads(\?.*)?$/, route =>
			new URL(route.request().url()).searchParams.get('ordem') === 'ANTIGOS'
				? route.fulfill({ status: 500, body: '' })
				: route.fallback(),
		)
		await page.goto('/dwhub/leads/lista')
		await expect(linhas(page)).toHaveCount(9)
		const botao = barra(page).locator('[data-slot="ordem-da-lista"] button')
		await expect(botao).toHaveText('Mais recentes')

		await clicar(botao)
		await expect(page).toHaveURL(/\/dwhub\/leads\/lista\?ordem=ANTIGOS$/)
		await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
		expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
		await expect(botao).toBeFocused()
		await expect(botao).toHaveText('Mais antigos')

		// a ordem se desfaz dali: a leitura de antes volta, e o foco segue no botão
		await clicar(botao)
		await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
		await expect(linhas(page)).toHaveCount(9)
		await expect(page.locator('.dwhub-estado-erro')).toHaveCount(0)
		await expect(botao).toHaveText('Mais recentes')
		await expect(botao).toBeFocused()
	})
})

test('o N de M muda com a busca', async ({ page }) => {
	await entrarComoGerente(page)
	const pedidos = await filaDoGerente(page)
	await page.goto('/dwhub/leads/lista?estado=NOVO')
	await expect(linhas(page)).toHaveCount(5)
	await expect(totalDaBarra(page, '5 leads')).toBeVisible()
	await expect(page.getByText(/ de \d+ leads$/)).toHaveCount(0)

	await busca(page, BUSCA_DA_A02).fill('Ana')
	// o M é o da aba (NOVO: 5), e não o da fila inteira (9)
	await expect(totalDaBarra(page, '2 de 5 leads')).toBeVisible()
	await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe('Ana')
	expect(new URL(page.url()).searchParams.get('estado')).toBe('NOVO')
	await expect(linhas(page)).toHaveCount(2)
	expect(pedidos.at(-1)).toContain('busca=Ana')

	// outra aba, o mesmo texto: o M acompanha a aba
	await clicar(page.getByRole('tab', { name: /^Todos/ }))
	await expect(totalDaBarra(page, '2 de 9 leads')).toBeVisible()

	await clicar(limparTudo(page))
	await expect(totalDaBarra(page, '9 leads')).toBeVisible()
	await expect(page.getByText(/ de \d+ leads$/)).toHaveCount(0)
})

// --- B02 · Meus leads, do corretor -----------------------------------------------------------------------------

const leadDoCorretor = (id: string, cliente: string, estado: string) => ({
	id,
	clienteId: null,
	cliente,
	cpf: '',
	motivoDoBloqueio: null,
	esperandoDesdeEm: horasAtras(2),
	estado,
	podeLiberar: false,
	podeEncerrar: true,
	proximoContato: 'CONTATO_PENDENTE',
	origem: null,
	observacao: null,
})

const LEADS_DO_CORRETOR = [
	leadDoCorretor('c1', 'Ana Souza', 'NOVO'),
	leadDoCorretor('c2', 'Ana Lima', 'NOVO'),
	leadDoCorretor('c3', 'Bruno Dias', 'NOVO'),
	leadDoCorretor('c4', 'Carla Nunes', 'NOVO'),
	leadDoCorretor('c5', 'Diego Reis', 'NOVO'),
	leadDoCorretor('c6', 'Elisa Prado', 'RECUPERADO'),
	leadDoCorretor('c7', 'Fabio Mota', 'RECUPERADO'),
	leadDoCorretor('c8', 'Gil Santos', 'CONTATO_PENDENTE'),
	leadDoCorretor('c9', 'Hugo Leal', 'SEM_POSSIBILIDADE'),
]

const CONTAGEM_DO_CORRETOR = {
	TODOS: 9,
	NOVO: 5,
	CONTATO_PENDENTE: 1,
	CONTATO_REALIZADO: 0,
	EM_AVALIACAO: 0,
	RECUPERADO: 2,
	SEM_POSSIBILIDADE: 1,
}

async function filaDoCorretor(page: Page) {
	const pedidos: string[] = []
	await page.route(new RegExp(`^${API}/hub/corretor/leads(\\?.*)?$`), route => {
		const url = new URL(route.request().url())
		pedidos.push(url.search)
		const estado = url.searchParams.get('estado')
		const texto = (url.searchParams.get('busca') ?? '').toLowerCase()
		const leads = LEADS_DO_CORRETOR.filter(
			l => (!estado || l.estado === estado) && (!texto || l.cliente.toLowerCase().includes(texto)),
		)
		return json(route, {
			contagem: CONTAGEM_DO_CORRETOR,
			pagina: { atual: Number(url.searchParams.get('pagina') ?? 1), porPagina: 20, total: leads.length },
			ordem: url.searchParams.get('ordem') ?? 'RECENTES',
			leads,
			agora: new Date().toISOString(),
			enviados: [],
		})
	})
	return pedidos
}

const entrarComoCorretor = (page: Page) => entrarComo(page, 'CORRETOR', 'Marcos Silva')

const BUSCA_DA_B02 = 'Buscar lead'

test.describe('B02', () => {
	test('tem a aba Recuperado e não tem o "Todos os status"', async ({ page }) => {
		await entrarComoCorretor(page)
		await filaDoCorretor(page)
		await page.goto('/dwhub/leads?estado=RECUPERADO')
		await expect(linhas(page)).toHaveCount(2)

		// a aba Recuperado existe, vem da URL e se alcança pelo clique
		const recuperado = page.getByRole('tab', { name: /^Recuperado/ })
		await expect(recuperado).toHaveAttribute('aria-selected', 'true')
		await clicar(page.getByRole('tab', { name: /^Novo/ }))
		await expect(recuperado).toHaveAttribute('aria-selected', 'false')
		await expect(linhas(page)).toHaveCount(5)
		await clicar(recuperado)
		await expect(recuperado).toHaveAttribute('aria-selected', 'true')
		await expect.poll(() => new URL(page.url()).searchParams.get('estado')).toBe('RECUPERADO')
		await expect(linhas(page)).toHaveCount(2)
		await expect(linhas(page).filter({ hasText: 'Elisa Prado' })).toHaveCount(1)

		// as ausências, com a barra e as abas à vista no mesmo lugar
		await expect(barra(page)).toBeVisible()
		await expect(page.getByRole('tab', { name: /^Todos/ })).toBeVisible()
		await expect(busca(page, BUSCA_DA_B02)).toBeVisible()
		await expect(page.getByText('Todos os status')).toHaveCount(0)
		await expect(page.getByRole('button', { name: /Filtrar por status/ })).toHaveCount(0)
		await expect(filtrar(page)).toHaveCount(0)
	})

	/**
	 * As sete abas passam de 1024 px: a faixa rola por dentro (e não a página), a última chega à vista pelo teclado, e o
	 * anel de foco da aba tem onde ser desenhado (a lista que rola corta o que passa da caixa dela).
	 */
	test('a 1024 px a faixa das abas rola por dentro, e a última chega à vista sem rolar a página', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1024, height: 768 })
		await entrarComoCorretor(page)
		await filaDoCorretor(page)
		await page.goto('/dwhub/leads')
		await expect(linhas(page)).toHaveCount(9)

		const lista = page.getByRole('tablist')
		const medidaDaLista = () =>
			lista.evaluate(el => ({ rola: el.scrollWidth > el.clientWidth + 1, esquerda: el.scrollLeft }))
		expect((await medidaDaLista()).rola).toBe(true)

		// o anel de foco (2 px de traço, 2 de afastamento) de "Todos" cabe à esquerda dele: a lista que rola corta o que passa
		const todos = page.getByRole('tab', { name: /^Todos/ })
		await todos.focus()
		await expect(todos).toBeFocused()
		const [caixaDaListaNoInicio, caixaDeTodos] = [await lista.boundingBox(), await todos.boundingBox()]
		if (!caixaDaListaNoInicio || !caixaDeTodos) throw new Error('a lista e a aba têm de estar na página')
		expect(caixaDeTodos.x - caixaDaListaNoInicio.x).toBeGreaterThanOrEqual(4)

		await page.keyboard.press('End')
		const ultima = page.getByRole('tab', { name: /^Sem possibilidade/ })
		await expect(ultima).toBeFocused()
		await expect.poll(async () => (await medidaDaLista()).esquerda).toBeGreaterThan(0)

		const [caixaDaLista, caixaDaAba] = [await lista.boundingBox(), await ultima.boundingBox()]
		if (!caixaDaLista || !caixaDaAba) throw new Error('a lista e a aba têm de estar na página')
		// à vista, com o anel: a última aba para a 4 px ou mais da borda da lista (a borda esmaecida a rolagem deixa livre)
		expect(caixaDaLista.x + caixaDaLista.width - (caixaDaAba.x + caixaDaAba.width)).toBeGreaterThanOrEqual(4)
		// o anel de foco cabe em cima e embaixo da aba
		expect(caixaDaAba.y - caixaDaLista.y).toBeGreaterThanOrEqual(4)
		expect(caixaDaLista.y + caixaDaLista.height - (caixaDaAba.y + caixaDaAba.height)).toBeGreaterThanOrEqual(
			4,
		)
		const documento = await page.evaluate(() => ({
			rola: document.documentElement.scrollWidth,
			cabe: document.documentElement.clientWidth,
			esquerda: window.scrollX,
		}))
		expect(documento.rola).toBeLessThanOrEqual(documento.cabe)
		expect(documento.esquerda).toBe(0)
	})

	/**
	 * A aba ativa vem da URL e cabe a 1440 px, onde a lista não rola. Quando só a largura muda (a janela estreita, o
	 * aparelho gira), a lista passa a rolar sem que a aba ativa tenha mudado: ela sai da faixa visível, e o `[ativa]` não
	 * dispara de novo. O observador da lista a traz de volta.
	 */
	test('a aba ativa fica à vista quando a janela estreita', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 })
		await entrarComoCorretor(page)
		await filaDoCorretor(page)
		await page.goto('/dwhub/leads?estado=SEM_POSSIBILIDADE')
		await expect(linhas(page)).toHaveCount(1)
		const lista = page.getByRole('tablist')
		const ativa = page.getByRole('tab', { name: /^Sem possibilidade/ })
		await expect(ativa).toHaveAttribute('aria-selected', 'true')
		// a 1440 a lista cabe inteira: nada rola, e a ativa está à vista de graça
		expect(await lista.evaluate(el => el.scrollWidth > el.clientWidth + 1)).toBe(false)

		await page.setViewportSize({ width: 1024, height: 768 })
		expect(await lista.evaluate(el => el.scrollWidth > el.clientWidth + 1)).toBe(true)
		const folgaNaFaixa = async () => {
			const [caixaDaLista, caixaDaAba] = [await lista.boundingBox(), await ativa.boundingBox()]
			if (!caixaDaLista || !caixaDaAba) throw new Error('a lista e a aba têm de estar na página')
			const sobraDaDireita = caixaDaLista.x + caixaDaLista.width - (caixaDaAba.x + caixaDaAba.width)
			const sobraDaEsquerda = caixaDaAba.x - caixaDaLista.x
			return Math.min(sobraDaDireita, sobraDaEsquerda)
		}
		// inteira na faixa, a 4 px ou mais das bordas (o anel de foco), e o foco onde estava
		await expect.poll(folgaNaFaixa).toBeGreaterThanOrEqual(4)
		await expect(ativa).not.toBeFocused()
	})

	test('Limpar tudo em menos de 300 ms deixa o campo vazio e a URL sem a busca velha', async ({ page }) => {
		await page.clock.install()
		await entrarComoCorretor(page)
		const pedidos = await filaDoCorretor(page)
		await page.goto('/dwhub/leads')
		await expect(linhas(page)).toHaveCount(9)
		const campo = busca(page, BUSCA_DA_B02)

		await clicar(campo)
		await pararORelogio(page)
		await campo.fill('Ana')
		await expect(campo).toHaveValue('Ana')
		expect(new URL(page.url()).searchParams.get('busca')).toBeNull()
		await expect(limparTudo(page)).toBeVisible()

		await clicar(limparTudo(page))
		await expect(campo).toHaveValue('')
		await expect(limparTudo(page)).toHaveCount(0)
		expect(new URL(page.url()).search).toBe('')

		await page.clock.runFor(1_000)
		await expect(campo).toHaveValue('')
		expect(new URL(page.url()).search).toBe('')
		expect(pedidos.filter(p => p.includes('busca='))).toEqual([])
		await expect(linhas(page)).toHaveCount(9)
	})

	test('o texto que fica chega à API depois do mesmo atraso', async ({ page }) => {
		await page.clock.install()
		await entrarComoCorretor(page)
		const pedidos = await filaDoCorretor(page)
		await page.goto('/dwhub/leads')
		await expect(linhas(page)).toHaveCount(9)
		const campo = busca(page, BUSCA_DA_B02)

		await clicar(campo)
		await pararORelogio(page)
		await campo.fill('Ana')
		await expect(campo).toHaveValue('Ana')
		expect(new URL(page.url()).searchParams.get('busca')).toBeNull()
		expect(pedidos.filter(p => p.includes('busca='))).toEqual([])

		await page.clock.runFor(1_000)
		await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe('Ana')
		await expect.poll(() => pedidos.some(p => p.includes('busca=Ana'))).toBe(true)
		await expect(campo).toHaveValue('Ana')
		await expect(linhas(page)).toHaveCount(2)
	})

	test('o N de M da B02 muda com a busca', async ({ page }) => {
		await entrarComoCorretor(page)
		await filaDoCorretor(page)
		await page.goto('/dwhub/leads?estado=NOVO')
		await expect(linhas(page)).toHaveCount(5)
		await expect(totalDaBarra(page, '5 leads')).toBeVisible()

		await busca(page, BUSCA_DA_B02).fill('Ana')
		await expect(totalDaBarra(page, '2 de 5 leads')).toBeVisible()
		await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe('Ana')
		await expect(linhas(page)).toHaveCount(2)

		await clicar(limparTudo(page))
		await expect(totalDaBarra(page, '5 leads')).toBeVisible()
		await expect(busca(page, BUSCA_DA_B02)).toHaveValue('')
	})
})

// --- O encaixe e o clique em cada largura (L-374, L-379) -------------------------------------------------------

/** Largura × altura da janela de cada medida: o painel ancorado desce da barra, então a altura decide o lado dele. */
const LARGURAS: readonly (readonly [number, number])[] = [
	[1440, 900],
	[1024, 768],
	[901, 800],
	[390, 844],
]

const CAPTURAS = process.env.CAPTURAS_DA_BARRA

/** A caixa de cada chip e o que sobra dele na faixa; a página e a barra sem rolar de lado. */
async function medirAFaixa(page: Page) {
	return page.evaluate(() => {
		const caixa = (el: Element) => {
			const r = el.getBoundingClientRect()
			return { x: r.x, y: r.y, w: r.width, h: r.height, direita: r.right, base: r.bottom }
		}
		const raiz = document.documentElement
		const barra = document.querySelector('[data-slot="barra-de-filtros"]')
		const itens = [...document.querySelectorAll('[data-slot="tirar-filtro"]')].map(botao => {
			const chip = botao.parentElement as HTMLElement
			const faixa = chip.parentElement as HTMLElement
			return {
				chip: caixa(chip),
				tirar: caixa(botao),
				faixa: caixa(faixa),
				faixaRola: faixa.scrollWidth > faixa.clientWidth + 1,
				faixaTemOverflow: ['auto', 'scroll'].includes(getComputedStyle(faixa).overflowX),
			}
		})
		return {
			janela: { w: window.innerWidth, h: window.innerHeight },
			documento: { rola: raiz.scrollWidth, cabe: raiz.clientWidth },
			barra: barra ? { rola: barra.scrollWidth, cabe: barra.clientWidth, ...caixa(barra) } : null,
			itens,
		}
	})
}

for (const [largura, altura] of LARGURAS) {
	test(`A02 a ${largura} px: o clique chega em cada controle e tudo cabe`, async ({ page }) => {
		await page.setViewportSize({ width: largura, height: altura })
		await entrarComoGerente(page)
		await filaDoGerente(page)
		await page.goto('/dwhub/leads/lista?estado=NOVO&triagem=NAO_TRIADO&atribuicao=SEM_CORRETOR')
		await expect(linhas(page)).toHaveCount(4)
		await expect(chips(page)).toHaveCount(2)
		const rotuloDoBotao = (n: number) => (largura > 900 ? `Filtrar (${n})` : `Filtros (${n})`)
		await expect(filtrar(page).getByText(rotuloDoBotao(2), { exact: true })).toBeVisible()

		const pasta = CAPTURAS ? join(CAPTURAS) : null
		if (pasta) mkdirSync(pasta, { recursive: true })
		const medidas: Record<string, unknown> = { largura, altura }

		const conferirFaixa = async (etapa: string) => {
			const m = await medirAFaixa(page)
			medidas[etapa] = m
			// sem rolagem de lado: a página e a barra
			expect(m.documento.rola, `${etapa}: o documento rola de lado`).toBeLessThanOrEqual(m.documento.cabe)
			if (m.barra) expect(m.barra.rola, `${etapa}: a barra rola de lado`).toBeLessThanOrEqual(m.barra.cabe)
			expect(m.itens.length, `${etapa}: há chips para medir`).toBeGreaterThan(0)
			m.itens.forEach((item, i) => {
				// cada chip na própria vaga: cabe na faixa (ou a faixa rola por dentro) e o ✕ não passa da borda do chip
				const cabeNaFaixa = item.chip.direita <= item.faixa.direita + 0.5 || item.faixaTemOverflow
				expect(cabeNaFaixa, `${etapa}: o chip ${i} passa da faixa e ela não rola`).toBe(true)
				expect(item.tirar.direita, `${etapa}: o ✕ do chip ${i} passa da borda do chip`).toBeLessThanOrEqual(
					item.chip.direita + 0.5,
				)
				const seguinte = m.itens[i + 1]
				if (seguinte) {
					// o seguinte começa depois (na mesma linha) ou embaixo (na quebra): nunca por cima
					const separados =
						seguinte.chip.x >= item.chip.direita - 0.5 || seguinte.chip.y >= item.chip.base - 0.5
					expect(separados, `${etapa}: o chip ${i + 1} cobre o chip ${i}`).toBe(true)
				}
			})
		}

		await conferirFaixa('fechado com 2 chips')

		// o botão abre o painel (desktop) ou a folha (celular), dentro da janela e sem cobrir nada que ficou
		await clicar(filtrar(page))
		await expect(filtrar(page)).toHaveAttribute('aria-expanded', 'true')
		await expect(painel(page)).toBeVisible()
		await expect
			.poll(async () => {
				const caixa = await painel(page).boundingBox()
				if (!caixa) return null
				return {
					dentro:
						caixa.x >= -0.5 &&
						caixa.y >= -0.5 &&
						caixa.x + caixa.width <= largura + 0.5 &&
						caixa.y + caixa.height <= altura + 0.5,
					folha: largura > 900 || Math.abs(caixa.y + caixa.height - altura) <= 1,
				}
			})
			.toEqual({ dentro: true, folha: true })
		medidas.painel = await painel(page).boundingBox()
		if (pasta && largura === 390)
			await page.screenshot({ path: join(pasta, `a02-${largura}-folha-aberta.png`) })

		// uma opção nova no painel: a origem ganha o chip e o botão conta três
		await clicar(opcao(page, 'Origem', 'Instagram'))
		await expect(opcao(page, 'Origem', 'Instagram').getByRole('radio')).toBeChecked()
		await expect(page.getByRole('button', { name: 'Tirar o filtro Origem: Instagram' })).toBeVisible()
		await expect(filtrar(page).getByText(rotuloDoBotao(3), { exact: true })).toBeVisible()
		const ver = painel(page).getByRole('button', { name: /^Ver / })
		await expect(ver).toHaveText('Ver 4 leads')
		await clicar(ver)
		await expect(painel(page)).toHaveCount(0)
		await expect(filtrar(page)).toBeFocused()
		await expect(filtrar(page)).toHaveAttribute('aria-expanded', 'false')

		await conferirFaixa('fechado com 3 chips')
		if (pasta && (largura === 1440 || largura === 390))
			await page.screenshot({ path: join(pasta, `a02-${largura}-filtro-ligado.png`), fullPage: true })

		// o ✕ do chip tira só o dele
		await clicar(page.getByRole('button', { name: 'Tirar o filtro Origem: Instagram' }))
		await expect(chips(page)).toHaveCount(2)
		await expect(filtrar(page).getByText(rotuloDoBotao(2), { exact: true })).toBeVisible()
		await expect.poll(() => new URL(page.url()).searchParams.get('origem')).toBeNull()

		// o "Limpar tudo" tira os que sobraram, e a aba fica
		await clicar(limparTudo(page))
		await expect(chips(page)).toHaveCount(0)
		await expect.poll(() => new URL(page.url()).search).toBe('?estado=NOVO')
		await expect(linhas(page)).toHaveCount(5)
		const final = await medirAFaixa(page)
		expect(final.documento.rola, 'sem filtro: o documento rola de lado').toBeLessThanOrEqual(
			final.documento.cabe,
		)

		if (pasta) writeFileSync(join(pasta, `medidas-a02-${largura}.json`), JSON.stringify(medidas, null, 2))
	})
}

// --- A6-fix · os controles numa linha, os chips e o "Limpar tudo" na de baixo (a partir de 901 px) ----------------

interface Caixa {
	x: number
	y: number
	w: number
	h: number
	base: number
	centro: number
}

/** A caixa de um elemento da barra, com o centro vertical: o texto do total é mais baixo que os botões de 48 px. */
async function caixaDe(alvo: Locator): Promise<Caixa> {
	await expect(alvo.first()).toBeVisible()
	const c = await alvo.first().boundingBox()
	if (!c) throw new Error('o controle não tem caixa')
	return { x: c.x, y: c.y, w: c.width, h: c.height, base: c.y + c.height, centro: c.y + c.height / 2 }
}

/**
 * Os cinco controles da 1ª linha da barra da A02, na ordem do desktop: a busca, o "Filtrar (n)", o "N de M", a ordem
 * e o "Selecionar". Mesma linha é o mesmo centro vertical (1 px de tolerância); os chips e o "Limpar tudo" é que
 * descem para a de baixo.
 */
async function medirAsLinhasDaBarra(page: Page) {
	const dentro = (seletor: string) => barra(page).locator(seletor)
	const controles = {
		busca: await caixaDe(dentro('[data-slot="busca"]')),
		filtrar: await caixaDe(dentro('[data-slot="filtrar"]')),
		total: await caixaDe(dentro('.dwhub-barra-de-filtros-total')),
		ordem: await caixaDe(dentro('[data-slot="ordem-da-lista"]')),
		selecionar: await caixaDe(dentro('[data-slot="acoes-em-lote"]')),
	}
	const abaixo = {
		chips: await Promise.all(
			(await dentro('[data-slot="tirar-filtro"]').all()).map(botao => caixaDe(botao.locator('..'))),
		),
		limpar: (await dentro('[data-slot="limpar-tudo"]').count())
			? await caixaDe(dentro('[data-slot="limpar-tudo"]'))
			: null,
	}
	const raiz = await page.evaluate(() => ({
		rola: document.documentElement.scrollWidth,
		cabe: document.documentElement.clientWidth,
	}))
	return { controles, abaixo, raiz }
}

function conferirALinhaDosControles(
	m: Awaited<ReturnType<typeof medirAsLinhasDaBarra>>,
	etapa: string,
	chips: number,
	comLimpar: boolean,
) {
	const { controles, abaixo, raiz } = m
	const centro = controles.busca.centro
	for (const [nome, caixa] of Object.entries(controles)) {
		expect(
			Math.abs(caixa.centro - centro),
			`${etapa}: o "${nome}" fica a ${Math.round(caixa.centro - centro)} px do centro da busca (mesma linha: até 1)`,
		).toBeLessThanOrEqual(1)
	}
	const fimDaLinha = Math.max(...Object.values(controles).map(c => c.base))
	expect(abaixo.chips.length, `${etapa}: chips na barra`).toBe(chips)
	abaixo.chips.forEach((chip, i) => {
		expect(chip.y, `${etapa}: o chip ${i} desce para a linha de baixo`).toBeGreaterThanOrEqual(
			fimDaLinha - 0.5,
		)
	})
	if (comLimpar) {
		expect(abaixo.limpar, `${etapa}: o "Limpar tudo" está na barra`).not.toBeNull()
		expect(
			abaixo.limpar?.y ?? 0,
			`${etapa}: o "Limpar tudo" desce para a linha de baixo`,
		).toBeGreaterThanOrEqual(fimDaLinha - 0.5)
	} else {
		expect(abaixo.limpar, `${etapa}: sem chip nem busca não há "Limpar tudo"`).toBeNull()
	}
	expect(raiz.rola, `${etapa}: o documento rola de lado`).toBeLessThanOrEqual(raiz.cabe)
}

const URL_COM_4_CHIPS =
	'/dwhub/leads/lista?estado=NOVO&triagem=NAO_TRIADO&atribuicao=SEM_CORRETOR&origem=INSTAGRAM&credito=RECUSADO&busca=Ana'

test('A02 os controles da barra ficam numa linha e os chips abaixo', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await entrarComoGerente(page)
	await filaDoGerente(page, { total: 128, daAba: 312 })

	for (const largura of [1024, 1280, 1440]) {
		await page.setViewportSize({ width: largura, height: 900 })
		const em = (estado: string) => `${estado} a ${largura} px`

		await page.goto('/dwhub/leads/lista?estado=NOVO')
		await expect(chips(page)).toHaveCount(0)
		await expect(totalDaBarra(page, '128 de 312 leads')).toBeVisible()
		conferirALinhaDosControles(await medirAsLinhasDaBarra(page), em('0 chips'), 0, false)

		await page.goto('/dwhub/leads/lista?estado=NOVO&triagem=NAO_TRIADO&atribuicao=SEM_CORRETOR&busca=Ana')
		await expect(chips(page)).toHaveCount(2)
		await expect(totalDaBarra(page, '128 de 312 leads')).toBeVisible()
		conferirALinhaDosControles(await medirAsLinhasDaBarra(page), em('2 chips e busca'), 2, true)

		await page.goto(URL_COM_4_CHIPS)
		await expect(chips(page)).toHaveCount(4)
		await expect(totalDaBarra(page, '128 de 312 leads')).toBeVisible()
		conferirALinhaDosControles(await medirAsLinhasDaBarra(page), em('4 chips e busca'), 4, true)
	}

	// o corte de 900 px: a 901 a 1ª linha cabe inteira com a caixa da busca cedendo, e a barra não rola de lado
	await page.setViewportSize({ width: 901, height: 800 })
	await page.goto('/dwhub/leads/lista?estado=NOVO')
	await expect(chips(page)).toHaveCount(0)
	await expect(totalDaBarra(page, '128 de 312 leads')).toBeVisible()
	conferirALinhaDosControles(await medirAsLinhasDaBarra(page), '0 chips a 901 px', 0, false)
})

test('A02 só com busca o Limpar tudo fica sozinho na 2ª linha', async ({ page }) => {
	await entrarComoGerente(page)
	await filaDoGerente(page)

	for (const largura of [1024, 1440]) {
		await page.setViewportSize({ width: largura, height: 900 })
		await page.goto('/dwhub/leads/lista?estado=NOVO&busca=Ana')
		await expect(chips(page)).toHaveCount(0)
		await expect(limparTudo(page)).toBeVisible()
		conferirALinhaDosControles(await medirAsLinhasDaBarra(page), `só a busca a ${largura} px`, 0, true)
	}
})

/**
 * A ordem do Tab na barra, do campo da busca até sair dela: cada parada com o centro da caixa e um nome para o
 * achado. O foco sai da barra quando o elemento ativo deixa de estar dentro dela.
 */
async function percorrerABarraComTab(page: Page) {
	const paradas: { nome: string; x: number; y: number }[] = []
	const ler = () =>
		page.evaluate(() => {
			const ativo = document.activeElement as HTMLElement | null
			const barra = document.querySelector('[data-slot="barra-de-filtros"]')
			if (!ativo || !barra?.contains(ativo)) return null
			const r = ativo.getBoundingClientRect()
			const nome =
				ativo
					.closest('[data-slot="ordem-da-lista"], [data-slot="acoes-em-lote"]')
					?.getAttribute('data-slot') ??
				ativo.getAttribute('data-slot') ??
				ativo.getAttribute('aria-label') ??
				ativo.tagName
			return { nome, x: r.x + r.width / 2, y: r.y + r.height / 2 }
		})
	await barra(page).locator('[data-slot="busca"] input').focus()
	for (let i = 0; i < 20; i++) {
		const parada = await ler()
		if (!parada) break
		paradas.push(parada)
		await page.keyboard.press('Tab')
	}
	return paradas
}

test('a 390 a ordem do Tab na barra segue a ordem visual', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await entrarComoGerente(page)
	await filaDoGerente(page)
	await page.goto('/dwhub/leads/lista?estado=NOVO&triagem=NAO_TRIADO&atribuicao=SEM_CORRETOR&busca=Ana')
	await expect(chips(page)).toHaveCount(2)
	await expect(limparTudo(page)).toBeVisible()
	await expect(barra(page).locator('[data-slot="ordem-da-lista"]')).toBeVisible()
	await expect(barra(page).locator('[data-slot="acoes-em-lote"]')).toBeVisible()

	const paradas = await percorrerABarraComTab(page)
	const nomes = paradas.map(p => p.nome).join(' → ')
	// busca, Filtros, Selecionar, os 2 chips, "Limpar tudo" e a ordem: o que a prova percorre, e não um laço vazio
	expect(paradas.length, `o Tab passou por: ${nomes}`).toBe(7)
	paradas.forEach((parada, i) => {
		const antes = paradas[i - 1]
		if (!antes) return
		expect(
			parada.y,
			`"${parada.nome}" (y ${Math.round(parada.y)}) vem depois de "${antes.nome}" (y ${Math.round(antes.y)}) e está mais acima; o Tab passou por: ${nomes}`,
		).toBeGreaterThanOrEqual(antes.y - 1)
		if (Math.abs(parada.y - antes.y) <= 1) {
			expect(
				parada.x,
				`"${parada.nome}" está na linha de "${antes.nome}" e à esquerda dele; o Tab passou por: ${nomes}`,
			).toBeGreaterThan(antes.x)
		}
	})
})

// --- A4c · D04/A03 (clientes do Gerente), B04 (clientes do corretor), D03/A11 (equipe) e A07 (financiamentos) --------

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

/** Uma lista com a barra: o que a prova precisa para montar a tela, abri-la numa aba e conferir o que a barra diz. */
interface TelaDeLista {
	nome: string
	entrar: (page: Page) => Promise<void>
	/** A API de mentira da tela; devolve a consulta de cada pedido. */
	montar: (page: Page) => Promise<string[]>
	/** A lista aberta numa aba com contagem menor que a de "Todos": o M do "N de M" é a dela. */
	aba: string
	campo: string
	texto: string
	/** O "N" da aba sem busca e o "N de M" com ela. */
	semBusca: string
	comBusca: string
	/** A busca vai à API; a da Equipe é local e só a URL a guarda. */
	naApi: boolean
	/** Telas com o "Filtrar (n)": a dimensão provada, a URL que já a traz e a rota que a falha derruba. */
	filtro?: {
		grupo: string
		opcao: string
		chip: string
		chave: string
		valor: string
		ver: string
		verSemFiltro: string
		falha: { rota: RegExp; url: string; chip: string; chave: string }
	}
}

const cpfMascarado = '•••.318.•••-••'

// D04/A03 · carteira do Gerente
const clienteDoGerente = (
	n: number,
	nome: string,
	etapa: string,
	credito: string | null,
	corretor: string,
) => ({
	id: uuid(n),
	nome,
	cpf: cpfMascarado,
	unidade: 'Reserva do Vale · T2 · 704',
	corretor,
	correspondente: 'Rodrigo Caldas',
	processoId: null,
	atualizadoEm: horasAtras(2),
	etapa,
	credito,
})

const CORRETORES_DO_GERENTE = [
	{ id: uuid(901), nome: 'Camila Rocha' },
	{ id: uuid(902), nome: 'Rodrigo Prado' },
]

const CLIENTES_DO_GERENTE = [
	clienteDoGerente(1, 'Ana Souza', 'FINANCIAMENTO', 'AGUARDANDO_ANALISE', 'Camila Rocha'),
	clienteDoGerente(2, 'Ana Lima', 'FINANCIAMENTO', 'NAO_APROVADO', 'Rodrigo Prado'),
	clienteDoGerente(3, 'Bruno Dias', 'FINANCIAMENTO', null, 'Camila Rocha'),
	clienteDoGerente(4, 'Carla Nunes', 'FINANCIAMENTO', null, 'Rodrigo Prado'),
	clienteDoGerente(5, 'Diego Reis', 'FINANCIAMENTO', 'AGUARDANDO_ANALISE', 'Camila Rocha'),
	clienteDoGerente(6, 'Hugo Leal', 'NEGOCIACAO_INICIADA', null, 'Camila Rocha'),
]

async function carteiraDoGerente(page: Page) {
	const pedidos: string[] = []
	await page.route(/\/hub\/admin\/clientes(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(url.search)
		const parametro = (chave: string) => url.searchParams.get(chave)
		const aba = parametro('aba')
		const texto = (parametro('busca') ?? '').toLowerCase()
		const credito = parametro('credito')
		const corretor = CORRETORES_DO_GERENTE.find(c => c.id === parametro('corretorId'))?.nome
		const clientes = CLIENTES_DO_GERENTE.filter(
			c =>
				(!aba || c.etapa === (aba === 'EM_NEGOCIACAO' ? 'NEGOCIACAO_INICIADA' : aba)) &&
				(!texto || c.nome.toLowerCase().includes(texto)) &&
				(!credito || c.credito === credito) &&
				(!corretor || c.corretor === corretor),
		)
		return json(route, {
			contagem: { TODOS: 6, EM_NEGOCIACAO: 1, FINANCIAMENTO: 5, CONTRATO_ASSINADO: 0, SEM_NEGOCIACAO: 0 },
			pagina: { atual: 1, porPagina: 50, total: clientes.length },
			corretores: CORRETORES_DO_GERENTE,
			clientes,
			recorte: { credito },
		})
	})
	return pedidos
}

// B04 · clientes do corretor
const clienteDoCorretor = (n: number, nome: string, etapa: string) => ({
	id: uuid(100 + n),
	nome,
	cpf: cpfMascarado,
	unidade: null,
	correspondente: null,
	atualizadoEm: horasAtras(2),
	etapa,
	telefone: null,
	negociacaoId: null,
	credito: null,
})

const CLIENTES_DO_CORRETOR = [
	clienteDoCorretor(1, 'Ana Souza', 'SIMULACAO_PRONTA'),
	clienteDoCorretor(2, 'Ana Lima', 'SIMULACAO_PRONTA'),
	clienteDoCorretor(3, 'Bruno Dias', 'FINANCIAMENTO'),
	clienteDoCorretor(4, 'Carla Nunes', 'FINANCIAMENTO'),
	clienteDoCorretor(5, 'Diego Reis', 'NEGOCIACAO_INICIADA'),
	clienteDoCorretor(6, 'Elisa Prado', 'DOCUMENTOS'),
	clienteDoCorretor(7, 'Fabio Mota', 'SEM_NEGOCIACAO'),
]

const ABA_DO_CORRETOR: Record<string, readonly string[]> = {
	EM_NEGOCIACAO: ['NEGOCIACAO_INICIADA', 'SIMULACAO_PRONTA', 'FINANCIAMENTO'],
	AGUARDANDO_DOCUMENTO: ['DOCUMENTOS'],
	SEM_NEGOCIACAO: ['SEM_NEGOCIACAO'],
}

async function carteiraDoCorretor(page: Page) {
	const pedidos: string[] = []
	await page.route(new RegExp(`^${API}/hub/corretor/clientes(\\?.*)?$`), route => {
		const url = new URL(route.request().url())
		pedidos.push(url.search)
		const aba = url.searchParams.get('aba')
		const etapa = url.searchParams.get('etapa')
		const texto = (url.searchParams.get('busca') ?? '').toLowerCase()
		const clientes = CLIENTES_DO_CORRETOR.filter(
			c =>
				(!aba || (ABA_DO_CORRETOR[aba] ?? []).includes(c.etapa)) &&
				(!etapa || c.etapa === etapa) &&
				(!texto || c.nome.toLowerCase().includes(texto)),
		)
		return json(route, {
			contagem: { TODOS: 7, EM_NEGOCIACAO: 5, AGUARDANDO_DOCUMENTO: 1, SEM_NEGOCIACAO: 1 },
			pagina: { atual: 1, porPagina: 50, total: clientes.length },
			clientes,
		})
	})
	return pedidos
}

// D03/A11 · equipe
const pessoa = (n: number, nome: string, papel: string) => ({
	id: uuid(200 + n),
	nome,
	email: `${nome.split(' ')[0]?.toLowerCase()}@dwimoveisjp.com.br`,
	papel,
	carga: 3,
	ultimaAtividadeEm: null,
	situacao: 'ATIVO',
	acoes: [],
})

const PESSOAS = [
	pessoa(1, 'Ana Souza', 'CORRETOR'),
	pessoa(2, 'Ana Lima', 'CORRETOR'),
	pessoa(3, 'Bruno Dias', 'CORRETOR'),
	pessoa(4, 'Carla Nunes', 'CORRETOR'),
	pessoa(5, 'Diego Reis', 'CORRESPONDENTE'),
	pessoa(6, 'Elisa Prado', 'CORRESPONDENTE'),
	pessoa(7, 'Gabriel Paiva', 'GERENTE'),
	pessoa(8, 'Fabio Mota', 'FINANCEIRO'),
]

const PAPEL_DA_ABA: Record<string, string> = {
	CORRETORES: 'CORRETOR',
	CORRESPONDENTES: 'CORRESPONDENTE',
	ADMINISTRADORES: 'GERENTE',
	FINANCEIRO: 'FINANCEIRO',
}

async function equipeDoGerente(page: Page) {
	const pedidos: string[] = []
	await page.route(/\/hub\/admin\/equipe(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(url.search)
		const aba = url.searchParams.get('aba')
		const pessoas = PESSOAS.filter(p => !aba || p.papel === PAPEL_DA_ABA[aba])
		return json(route, {
			indicadores: {
				corretoresAtivos: 4,
				corretoresSemLeadNaSemana: 0,
				correspondentesAtivos: 2,
				cargaMediaDoCorrespondente: 3,
				convitesPendentes: 0,
				conviteMaisAntigoEm: null,
			},
			contagem: {
				TODOS: 8,
				CORRETORES: 4,
				CORRESPONDENTES: 2,
				ADMINISTRADORES: 1,
				FINANCEIRO: 1,
				DESATIVADOS: 0,
			},
			pessoas,
		})
	})
	return pedidos
}

// A07 · financiamentos (o Gerente lê a fila da imobiliária inteira)
const processo = (n: number, cliente: string, etapa: string, protocolo: string) => ({
	id: `p${n}`,
	cliente,
	unidade: 'Reserva do Vale · T2 · 704',
	correspondente: 'Rodrigo Caldas',
	protocolo,
	paradoDesdeEm: '2026-11-20T12:00:00.000Z',
	etapa,
})

const PROCESSOS = [
	processo(1, 'Ana Souza', 'EM_ANALISE', '2026-0841'),
	processo(2, 'Ana Lima', 'EM_ANALISE', '2026-0842'),
	processo(3, 'Bruno Dias', 'EM_ANALISE', '2026-0843'),
	processo(4, 'Carla Nunes', 'EM_ANALISE', '2026-0844'),
	processo(5, 'Diego Reis', 'DOCUMENTOS_RECEBIDOS', '2026-0845'),
	processo(6, 'Elisa Prado', 'DOCUMENTOS_RECEBIDOS', '2026-0846'),
]

async function filaDeFinanciamentos(page: Page) {
	const pedidos: string[] = []
	await page.route(/\/hub\/admin\/financiamentos(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(url.search)
		const etapa = url.searchParams.get('etapa')
		const texto = (url.searchParams.get('busca') ?? '').toLowerCase()
		const processos = PROCESSOS.filter(
			p =>
				(!etapa || p.etapa === (etapa === 'DOCUMENTOS' ? 'DOCUMENTOS_RECEBIDOS' : etapa)) &&
				(!texto || p.cliente.toLowerCase().includes(texto) || p.protocolo.includes(texto)),
		)
		return json(route, {
			indicadores: {
				abertos: 6,
				diasMediosEmAnalise: 2,
				emPendencia: 0,
				pendenciasAbertas: 0,
				conformesNoMes: 0,
				contratosNoMes: 0,
			},
			contagem: {
				TODOS: 6,
				DOCUMENTOS: 2,
				SIMULACAO: 0,
				ASSINATURA: 0,
				ENVIADO: 0,
				EM_ANALISE: 4,
				INCONFORME: 0,
			},
			pagina: { atual: 1, porPagina: 50, total: processos.length },
			processos,
		})
	})
	return pedidos
}

const D04: TelaDeLista = {
	nome: 'D04',
	entrar: entrarComoGerente,
	montar: carteiraDoGerente,
	aba: '/dwhub/clientes?aba=FINANCIAMENTO',
	campo: 'Buscar por nome ou CPF',
	texto: 'Ana',
	semBusca: '5 clientes',
	comBusca: '2 de 5 clientes',
	naApi: true,
	filtro: {
		grupo: 'Crédito',
		opcao: 'Aguardando análise de crédito',
		chip: 'Crédito: Aguardando análise de crédito',
		chave: 'credito',
		valor: 'AGUARDANDO_ANALISE',
		ver: 'Ver 2 clientes',
		verSemFiltro: 'Ver 5 clientes',
		falha: {
			rota: /\/hub\/admin\/clientes(\?.*)?$/,
			url: '/dwhub/clientes?credito=NAO_APROVADO',
			chip: 'Crédito: Crédito não aprovado',
			chave: 'credito',
		},
	},
}

const B04: TelaDeLista = {
	nome: 'B04',
	entrar: entrarComoCorretor,
	montar: carteiraDoCorretor,
	aba: '/dwhub/clientes?aba=EM_NEGOCIACAO',
	campo: 'Buscar por nome ou CPF',
	texto: 'Ana',
	semBusca: '5 clientes',
	comBusca: '2 de 5 clientes',
	naApi: true,
	filtro: {
		grupo: 'Etapa',
		opcao: 'Simulação pronta',
		chip: 'Etapa: Simulação pronta',
		chave: 'etapa',
		valor: 'SIMULACAO_PRONTA',
		ver: 'Ver 2 clientes',
		verSemFiltro: 'Ver 5 clientes',
		falha: {
			rota: new RegExp(`^${API}/hub/corretor/clientes(\\?.*)?$`),
			url: '/dwhub/clientes?etapa=SIMULACAO_PRONTA',
			chip: 'Etapa: Simulação pronta',
			chave: 'etapa',
		},
	},
}

const D03: TelaDeLista = {
	nome: 'D03',
	entrar: entrarComoGerente,
	montar: equipeDoGerente,
	aba: '/dwhub/equipe?aba=CORRETORES',
	campo: 'Buscar pessoa',
	texto: 'Ana',
	semBusca: '4 pessoas',
	comBusca: '2 de 4 pessoas',
	naApi: false,
}

const A07: TelaDeLista = {
	nome: 'A07',
	entrar: entrarComoGerente,
	montar: filaDeFinanciamentos,
	aba: '/dwhub/financiamentos?etapa=EM_ANALISE',
	campo: 'Buscar cliente ou protocolo',
	texto: 'Ana',
	semBusca: '4 processos',
	comBusca: '2 de 4 processos',
	naApi: true,
}

/** A B02 entra só no encaixe (o resto dela está acima). */
const B02: TelaDeLista = {
	nome: 'B02',
	entrar: entrarComoCorretor,
	montar: filaDoCorretor,
	aba: '/dwhub/leads?estado=NOVO',
	campo: BUSCA_DA_B02,
	texto: 'Ana',
	semBusca: '5 leads',
	comBusca: '2 de 5 leads',
	naApi: true,
}

const TELAS_DA_A4C = [D04, B04, D03, A07]

/** A barra por dentro: nenhum item passa da borda dela nem cobre o vizinho; a página e a barra sem rolar de lado. */
async function medirABarra(page: Page) {
	return page.evaluate(() => {
		const caixa = (el: Element) => {
			const r = el.getBoundingClientRect()
			return { x: r.x, y: r.y, w: r.width, h: r.height, direita: r.right, base: r.bottom }
		}
		const raiz = document.documentElement
		const barra = document.querySelector('[data-slot="barra-de-filtros"]')
		if (!barra) return null
		const linha = barra.lastElementChild
		const itens = linha ? [...linha.children].map(caixa).filter(c => c.w > 0 && c.h > 0) : []
		// o que passa da borda da janela, para o achado dizer quem rolou a página (os mais fundos primeiro)
		const estouros = [...document.body.querySelectorAll('*')]
			.filter(el => el.getBoundingClientRect().right > raiz.clientWidth + 0.5 && el.children.length === 0)
			.slice(0, 4)
			.map(
				el =>
					`${el.tagName.toLowerCase()}.${String(el.className)} direita=${Math.round(el.getBoundingClientRect().right)}`,
			)
		return {
			documento: { rola: raiz.scrollWidth, cabe: raiz.clientWidth },
			barra: { rola: barra.scrollWidth, cabe: barra.clientWidth, ...caixa(barra) },
			itens,
			estouros,
		}
	})
}

for (const tela of TELAS_DA_A4C) {
	test.describe(tela.nome, () => {
		test('o N de M muda com a busca', async ({ page }) => {
			await tela.entrar(page)
			const pedidos = await tela.montar(page)
			await page.goto(tela.aba)
			await expect(totalDaBarra(page, tela.semBusca)).toBeVisible()
			await expect(barra(page).getByText(/ de \d+ /)).toHaveCount(0)

			await busca(page, tela.campo).fill(tela.texto)
			// o M é o da aba aberta, e não o da lista inteira
			await expect(totalDaBarra(page, tela.comBusca)).toBeVisible()
			await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe(tela.texto)
			if (tela.naApi) expect(pedidos.at(-1)).toContain(`busca=${tela.texto}`)

			await clicar(limparTudo(page))
			await expect(totalDaBarra(page, tela.semBusca)).toBeVisible()
			await expect(barra(page).getByText(/ de \d+ /)).toHaveCount(0)
			await expect(busca(page, tela.campo)).toHaveValue('')
		})

		test('Limpar tudo em menos de 300 ms deixa o campo vazio', async ({ page }) => {
			await page.clock.install()
			await tela.entrar(page)
			const pedidos = await tela.montar(page)
			await page.goto(tela.aba)
			await expect(totalDaBarra(page, tela.semBusca)).toBeVisible()
			const campo = busca(page, tela.campo)
			const inicial = new URL(page.url()).search

			await clicar(campo)
			await pararORelogio(page)
			await campo.fill(tela.texto)
			await expect(campo).toHaveValue(tela.texto)
			expect(new URL(page.url()).search).toBe(inicial)
			await expect(limparTudo(page)).toBeVisible()

			await clicar(limparTudo(page))
			await expect(campo).toHaveValue('')
			await expect(limparTudo(page)).toHaveCount(0)
			expect(new URL(page.url()).search).toBe(inicial)

			await page.clock.runFor(1_000)
			await expect(campo).toHaveValue('')
			expect(new URL(page.url()).search).toBe(inicial)
			expect(pedidos.filter(p => p.includes('busca='))).toEqual([])
		})

		// o par de controle: sem o "Limpar tudo", o mesmo atraso leva o texto à URL (e à API, quando a busca vai a ela)
		test(`o texto que fica chega à ${tela.naApi ? 'API' : 'URL'} depois do mesmo atraso`, async ({
			page,
		}) => {
			await page.clock.install()
			await tela.entrar(page)
			const pedidos = await tela.montar(page)
			await page.goto(tela.aba)
			await expect(totalDaBarra(page, tela.semBusca)).toBeVisible()
			const campo = busca(page, tela.campo)

			await clicar(campo)
			await pararORelogio(page)
			await campo.fill(tela.texto)
			await expect(campo).toHaveValue(tela.texto)
			expect(new URL(page.url()).searchParams.get('busca')).toBeNull()
			expect(pedidos.filter(p => p.includes('busca='))).toEqual([])

			await page.clock.runFor(1_000)
			await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe(tela.texto)
			if (tela.naApi) await expect.poll(() => pedidos.some(p => p.includes(`busca=${tela.texto}`))).toBe(true)
			await expect(campo).toHaveValue(tela.texto)
		})

		const filtro = tela.filtro
		if (filtro) {
			test('abrir o "Filtrar (n)", escolher no painel, ver o chip, tirar o chip e "Limpar tudo"', async ({
				page,
			}) => {
				await tela.entrar(page)
				await tela.montar(page)
				await page.goto(tela.aba)
				await expect(totalDaBarra(page, tela.semBusca)).toBeVisible()
				await expect(filtrar(page)).toBeVisible()
				await expect(chips(page)).toHaveCount(0)

				await clicar(filtrar(page))
				await expect(filtrar(page)).toHaveAttribute('aria-expanded', 'true')
				const ver = painel(page).getByRole('button', { name: /^Ver / })
				await expect(ver).toHaveText(filtro.verSemFiltro)

				await clicar(opcao(page, filtro.grupo, filtro.opcao))
				await expect(opcao(page, filtro.grupo, filtro.opcao).getByRole('radio')).toBeChecked()
				await expect.poll(() => new URL(page.url()).searchParams.get(filtro.chave)).toBe(filtro.valor)
				// o rodapé da folha diz o total da tela, na unidade dela
				await expect(ver).toHaveText(filtro.ver)
				await clicar(ver)
				await expect(painel(page)).toHaveCount(0)
				await expect(filtrar(page)).toBeFocused()
				await expect(filtrar(page)).toContainText('Filtrar (1)')
				const chip = page.getByRole('button', { name: `Tirar o filtro ${filtro.chip}` })
				await expect(chip).toBeVisible()

				await clicar(chip)
				await expect(chips(page)).toHaveCount(0)
				await expect.poll(() => new URL(page.url()).searchParams.get(filtro.chave)).toBeNull()
				await expect(totalDaBarra(page, tela.semBusca)).toBeVisible()

				// o filtro e a busca juntos, e o "Limpar tudo" tira os dois e deixa a aba
				await clicar(filtrar(page))
				await clicar(opcao(page, filtro.grupo, filtro.opcao))
				await clicar(painel(page).getByRole('button', { name: /^Ver / }))
				await busca(page, tela.campo).fill(tela.texto)
				await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe(tela.texto)
				await clicar(limparTudo(page))
				await expect(chips(page)).toHaveCount(0)
				await expect(busca(page, tela.campo)).toHaveValue('')
				await expect.poll(() => new URL(page.url()).search).toBe(new URL(`http://x${tela.aba}`).search)
			})

			test('a 390 o painel é a folha de baixo, e o rodapé diz "Ver N clientes"', async ({ page }) => {
				await page.setViewportSize({ width: 390, height: 844 })
				await tela.entrar(page)
				await tela.montar(page)
				await page.goto(tela.aba)
				await expect(totalDaBarra(page, tela.semBusca)).toBeVisible()
				await clicar(filtrar(page))
				await expect(painel(page)).toBeVisible()
				await expect
					.poll(async () => {
						const caixa = await painel(page).boundingBox()
						if (!caixa) return null
						return {
							colada: Math.abs(caixa.y + caixa.height - 844) <= 1,
							larga: Math.abs(caixa.width - 390) <= 1,
						}
					})
					.toEqual({ colada: true, larga: true })
				await clicar(opcao(page, filtro.grupo, filtro.opcao))
				await expect(painel(page).getByRole('button', { name: /^Ver / })).toHaveText(filtro.ver)
				await clicar(painel(page).getByRole('button', { name: /^Ver / }))
				await expect(painel(page)).toHaveCount(0)
				await expect(chips(page)).toHaveCount(1)
			})

			test('a leitura que falha mantém o chip para desfazer', async ({ page }) => {
				await tela.entrar(page)
				const pedidos: string[] = []
				await page.route(filtro.falha.rota, route => {
					pedidos.push(new URL(route.request().url()).search)
					return route.fulfill({ status: 500, body: '' })
				})
				await page.goto(filtro.falha.url)

				await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
				await expect(barra(page)).toBeVisible()
				await expect(filtrar(page)).toContainText('Filtrar (1)')
				const chip = page.getByRole('button', { name: `Tirar o filtro ${filtro.falha.chip}` })
				await expect(chip).toBeVisible()

				await clicar(filtrar(page))
				await expect(painel(page)).toContainText('Não foi possível contar')
				await clicar(painel(page).getByRole('button', { name: 'Fechar os filtros' }))
				await expect(painel(page)).toHaveCount(0)

				const antes = pedidos.length
				await clicar(chip)
				await expect(chips(page)).toHaveCount(0)
				await expect.poll(() => pedidos.length).toBeGreaterThan(antes)
				expect(pedidos.at(-1)).not.toContain(filtro.falha.chave)
				await expect(filtrar(page)).toBeVisible()
			})
		}
	})
}

test.describe('D04', () => {
	test('o chip do crédito desfaz o filtro', async ({ page }) => {
		await entrarComoGerente(page)
		const pedidos = await carteiraDoGerente(page)
		await page.goto('/dwhub/clientes?credito=AGUARDANDO_ANALISE')
		await expect(linhas(page)).toHaveCount(2)
		const chip = page.getByRole('button', { name: 'Tirar o filtro Crédito: Aguardando análise de crédito' })
		await expect(chip).toBeVisible()
		await expect(filtrar(page)).toContainText('Filtrar (1)')

		await clicar(chip)
		await expect(chip).toHaveCount(0)
		await expect(chips(page)).toHaveCount(0)
		await expect.poll(() => new URL(page.url()).searchParams.get('credito')).toBeNull()
		await expect(linhas(page)).toHaveCount(6)
		expect(pedidos.at(-1)).not.toContain('credito')
		await expect(filtrar(page)).not.toContainText('(')
	})

	test('o chip do corretor desfaz o filtro', async ({ page }) => {
		await entrarComoGerente(page)
		const pedidos = await carteiraDoGerente(page)
		await page.goto(`/dwhub/clientes?corretor=${uuid(901)}`)
		await expect(linhas(page)).toHaveCount(4)
		const chip = page.getByRole('button', { name: 'Tirar o filtro Corretor: Camila Rocha' })
		await expect(chip).toBeVisible()
		await expect(filtrar(page)).toContainText('Filtrar (1)')
		expect(pedidos.at(-1)).toContain(`corretorId=${uuid(901)}`)

		await clicar(chip)
		await expect(chip).toHaveCount(0)
		await expect(chips(page)).toHaveCount(0)
		await expect.poll(() => new URL(page.url()).searchParams.get('corretor')).toBeNull()
		await expect(linhas(page)).toHaveCount(6)
		expect(pedidos.at(-1)).not.toContain('corretorId')
		await expect(filtrar(page)).not.toContainText('(')
	})

	test('o painel escolhe um corretor, o chip aparece, o ✕ tira e o "Limpar tudo" tira com a busca', async ({
		page,
	}) => {
		await entrarComoGerente(page)
		const pedidos = await carteiraDoGerente(page)
		await page.goto('/dwhub/clientes?aba=FINANCIAMENTO')
		await expect(totalDaBarra(page, '5 clientes')).toBeVisible()
		await expect(chips(page)).toHaveCount(0)

		await clicar(filtrar(page))
		const ver = painel(page).getByRole('button', { name: /^Ver / })
		await expect(ver).toHaveText('Ver 5 clientes')
		await clicar(opcao(page, 'Corretor', 'Rodrigo Prado'))
		await expect(opcao(page, 'Corretor', 'Rodrigo Prado').getByRole('radio')).toBeChecked()
		await expect.poll(() => new URL(page.url()).searchParams.get('corretor')).toBe(uuid(902))
		await expect(ver).toHaveText('Ver 2 clientes')
		await clicar(ver)
		await expect(painel(page)).toHaveCount(0)
		await expect(filtrar(page)).toBeFocused()
		await expect(filtrar(page)).toContainText('Filtrar (1)')
		await expect(linhas(page)).toHaveCount(2)
		expect(pedidos.at(-1)).toContain(`corretorId=${uuid(902)}`)

		const chip = page.getByRole('button', { name: 'Tirar o filtro Corretor: Rodrigo Prado' })
		await expect(chip).toBeVisible()
		await clicar(chip)
		await expect(chips(page)).toHaveCount(0)
		await expect.poll(() => new URL(page.url()).searchParams.get('corretor')).toBeNull()
		await expect(totalDaBarra(page, '5 clientes')).toBeVisible()

		// o corretor e a busca juntos, e o "Limpar tudo" tira os dois e deixa a aba
		await clicar(filtrar(page))
		await clicar(opcao(page, 'Corretor', 'Rodrigo Prado'))
		await clicar(painel(page).getByRole('button', { name: /^Ver / }))
		await busca(page, 'Buscar por nome ou CPF').fill('Ana')
		await expect.poll(() => new URL(page.url()).searchParams.get('busca')).toBe('Ana')
		await clicar(limparTudo(page))
		await expect(chips(page)).toHaveCount(0)
		await expect(busca(page, 'Buscar por nome ou CPF')).toHaveValue('')
		await expect.poll(() => new URL(page.url()).search).toBe('?aba=FINANCIAMENTO')
	})
})

test.describe('D03', () => {
	test('não tem o Filtrar', async ({ page }) => {
		await entrarComoGerente(page)
		await equipeDoGerente(page)
		await page.goto('/dwhub/equipe')
		// a barra, as abas e a busca à vista no mesmo lugar, antes de afirmar o que não está
		await expect(barra(page)).toBeVisible()
		await expect(page.getByRole('tab', { name: /^Corretores/ })).toBeVisible()
		await expect(busca(page, 'Buscar pessoa')).toBeVisible()
		await expect(totalDaBarra(page, '8 pessoas')).toBeVisible()
		await expect(filtrar(page)).toHaveCount(0)
		await expect(page.getByText('Filtrar por perfil')).toHaveCount(0)
		await expect(page.getByRole('button', { name: /Filtrar por perfil/ })).toHaveCount(0)
	})

	test('a aba Financeiro filtra a lista pelo perfil', async ({ page }) => {
		await entrarComoGerente(page)
		const pedidos = await equipeDoGerente(page)
		await page.goto('/dwhub/equipe')
		await expect(totalDaBarra(page, '8 pessoas')).toBeVisible()
		const financeiro = page.getByRole('tab', { name: /^Financeiro/ })
		await expect(financeiro).toBeVisible()

		await clicar(financeiro)
		await expect(financeiro).toHaveAttribute('aria-selected', 'true')
		await expect.poll(() => new URL(page.url()).searchParams.get('aba')).toBe('FINANCEIRO')
		expect(pedidos.at(-1)).toContain('aba=FINANCEIRO')
		await expect(page.getByText('Fabio Mota')).toBeVisible()
		await expect(page.getByText('Ana Souza')).toHaveCount(0)
		// uma pessoa só: o singular, e sem "de M" porque o total é o da aba
		await expect(totalDaBarra(page, '1 pessoa')).toBeVisible()
	})
})

test.describe('A07', () => {
	test('não tem o Filtrar', async ({ page }) => {
		await entrarComoGerente(page)
		await filaDeFinanciamentos(page)
		await page.goto('/dwhub/financiamentos')
		await expect(barra(page)).toBeVisible()
		await expect(page.getByRole('tab', { name: /^Em análise/ })).toBeVisible()
		await expect(busca(page, 'Buscar cliente ou protocolo')).toBeVisible()
		await expect(totalDaBarra(page, '6 processos')).toBeVisible()
		await expect(filtrar(page)).toHaveCount(0)
	})
})

// --- o encaixe e o clique em cada largura, nas telas da B02 e da A4c ----------------------------------------------

for (const tela of [B02, ...TELAS_DA_A4C]) {
	for (const [largura, altura] of LARGURAS) {
		const daBase = tela.nome === 'A07' && largura === 901
		const titulo = daBase
			? 'A07 a 901 px: o clique chega em cada controle (a rolagem lateral é da base, ver o teste próprio)'
			: `${tela.nome} a ${largura} px: o clique chega em cada controle e tudo cabe`
		test(titulo, async ({ page }) => {
			// DA BASE (medido em origin/main 969c85bc): as sete abas da A07 passam de 901 px sem a barra. Neste caso a
			// rolagem lateral não é conferida aqui (é o `test.fail` do teste logo depois do laço); o resto vale: clique,
			// barra, itens, painel, chip e "Limpar tudo".
			await page.setViewportSize({ width: largura, height: altura })
			await tela.entrar(page)
			await tela.montar(page)
			await page.goto(tela.aba)
			await expect(totalDaBarra(page, tela.semBusca)).toBeVisible()

			const conferir = async (etapa: string) => {
				const m = await medirABarra(page)
				expect(m, `${etapa}: a barra está na página`).not.toBeNull()
				if (!m) return
				// a rolagem lateral da A07 a 901 px é da base e fica no teste próprio (`test.fail`), não aqui
				if (!daBase) {
					expect(
						m.documento.rola,
						`${etapa}: o documento rola de lado; passam da borda: ${m.estouros.join(' | ')}`,
					).toBeLessThanOrEqual(m.documento.cabe)
					expect(m.barra.rola, `${etapa}: a barra rola de lado`).toBeLessThanOrEqual(m.barra.cabe)
				}
				expect(m.itens.length, `${etapa}: há itens na barra para medir`).toBeGreaterThan(0)
				m.itens.forEach((item, i) => {
					expect(item.direita, `${etapa}: o item ${i} passa da borda direita da barra`).toBeLessThanOrEqual(
						m.barra.direita + 0.5,
					)
					expect(item.x, `${etapa}: o item ${i} passa da borda esquerda da barra`).toBeGreaterThanOrEqual(
						m.barra.x - 0.5,
					)
					for (const [j, outro] of m.itens.entries()) {
						if (j <= i) continue
						const cobre =
							Math.min(item.direita, outro.direita) - Math.max(item.x, outro.x) > 0.5 &&
							Math.min(item.base, outro.base) - Math.max(item.y, outro.y) > 0.5
						expect(cobre, `${etapa}: o item ${j} cobre o item ${i}`).toBe(false)
					}
				})
			}

			await conferir('fechada')

			const filtro = tela.filtro
			if (filtro) {
				const rotulo = (n: number) => (largura > 900 ? `Filtrar (${n})` : `Filtros (${n})`)
				await clicar(filtrar(page))
				await expect(painel(page)).toBeVisible()
				await expect
					.poll(async () => {
						const caixa = await painel(page).boundingBox()
						if (!caixa) return null
						return (
							caixa.x >= -0.5 &&
							caixa.y >= -0.5 &&
							caixa.x + caixa.width <= largura + 0.5 &&
							caixa.y + caixa.height <= altura + 0.5
						)
					})
					.toBe(true)
				await clicar(opcao(page, filtro.grupo, filtro.opcao))
				await expect(page.getByRole('button', { name: `Tirar o filtro ${filtro.chip}` })).toBeVisible()
				await expect(filtrar(page).getByText(rotulo(1), { exact: true })).toBeVisible()
				const ver = painel(page).getByRole('button', { name: /^Ver / })
				await expect(ver).toHaveText(filtro.ver)
				await clicar(ver)
				await expect(painel(page)).toHaveCount(0)
				await expect(filtrar(page)).toBeFocused()
				await conferir('com um chip')
				await clicar(page.getByRole('button', { name: `Tirar o filtro ${filtro.chip}` }))
				await expect(chips(page)).toHaveCount(0)
			}

			// com busca a barra ganha o "Limpar tudo" e o "N de M": a faixa mais cheia
			await clicar(busca(page, tela.campo))
			await busca(page, tela.campo).fill(tela.texto)
			await expect(limparTudo(page)).toBeVisible()
			await expect(totalDaBarra(page, tela.comBusca)).toBeVisible()
			await conferir('com busca')
			await clicar(limparTudo(page))
			await expect(busca(page, tela.campo)).toHaveValue('')
			await expect(limparTudo(page)).toHaveCount(0)
			const final = await medirABarra(page)
			if (!daBase) {
				expect(final?.documento.rola, 'sem busca: o documento rola de lado').toBeLessThanOrEqual(
					final?.documento.cabe ?? 0,
				)
			}
		})
	}
}

// DA BASE: as sete abas da A07 a 901 px fazem o documento rolar 957 px e a barra rolar 939 px para uma vaga de 865.
// Este é o único lugar que confere essa rolagem; o teste do laço acima, nessa largura, confere todo o resto.
// `test.fail` espera a falha "rola de lado" e só ela: qualquer outra falha (setup, tela fora do ar, barra ausente) é
// engolida aqui, o teste passa e o Playwright acusa "esperava falhar". Quando a A07 deixar de rolar, o teste também
// passa e o Playwright acusa: a linha sai, e o título do laço volta a dizer "tudo cabe".
test('A07 a 901 px: o documento e a barra não rolam de lado (da base: 957 e 939 px)', async ({ page }) => {
	test.fail(true, 'da base: as sete abas da A07 passam de 901 px')
	try {
		await page.setViewportSize({ width: 901, height: 800 })
		await A07.entrar(page)
		await A07.montar(page)
		await page.goto(A07.aba)
		await expect(totalDaBarra(page, A07.semBusca)).toBeVisible()
		const m = await medirABarra(page)
		expect(m, 'a barra não está na página').not.toBeNull()
		expect(m?.documento.rola, 'o documento rola de lado').toBeLessThanOrEqual(m?.documento.cabe ?? 0)
		expect(m?.barra.rola, 'a barra rola de lado').toBeLessThanOrEqual(m?.barra.cabe ?? 0)
	} catch (erro) {
		if (String(erro instanceof Error ? erro.message : erro).includes('rola de lado')) throw erro
	}
})

// --- 125-D2c · A aba "Vencendo o prazo", o "Follow-up mensal" do cabeçalho e o cabeçalho preso -----------------------

const CAMILA_D = '44444444-4444-4444-8444-444444444444'
const nomeD = (i: number) => `Lead D${String(i).padStart(2, '0')} Souza`

/**
 * Dez leads da A02 sem corretor, com o ⋯ de três itens (Triar, Delegar, Vincular) e o botão cheio "Enviar ao corretor".
 * Os de número 3, 6 e 9 vencem o prazo.
 */
const LEADS_D = Array.from({ length: 10 }, (_, k) =>
	lead(`d${k + 1}`, nomeD(k + 1), 'CONTATO_PENDENTE', {
		podeVincular: true,
		mesmoWhatsApp: null,
		vencendoOPrazo: [3, 6, 9].includes(k + 1),
	}),
)

/**
 * A A02 que sabe recortar por prazo (a chave `prazo` no `recorte`, D-3): `prazo=VENCENDO` devolve só os que vencem.
 * Devolve a consulta de cada pedido, na ordem.
 */
async function lerAGerenteComPrazo(page: Page, leads: typeof LEADS_D) {
	const pedidos: URLSearchParams[] = []
	await page.route(/\/hub\/(dono|gerente)\/leads(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(url.searchParams)
		const vencendo = url.searchParams.get('prazo') === 'VENCENDO'
		const estado = url.searchParams.get('estado')
		const lista = leads.filter(l => (!vencendo || l.vencendoOPrazo) && (!estado || l.estado === estado))
		return json(route, {
			indicadores: {
				naFila: leads.length,
				novosNaSemana: 0,
				contatoPendente: leads.length,
				vencendoOPrazo: leads.filter(l => l.vencendoOPrazo).length,
				recuperadosNoMes: 0,
				recuperadosSobreContatados: 0,
			},
			prazoDeContatoDias: 2,
			contagem: {
				TODOS: leads.length,
				NOVO: 0,
				CONTATO_PENDENTE: leads.length,
				CONTATO_REALIZADO: 0,
				EM_AVALIACAO: 0,
				RECUPERADO: 0,
			},
			pagina: { atual: 1, porPagina: 20, total: lista.length },
			corretores: [{ id: CAMILA_D, nome: 'Camila Rocha' }],
			correspondentes: [],
			paraEnviar: [{ id: CAMILA_D, nome: 'Camila Rocha', email: 'camila@dwimoveisjp.com.br' }],
			leads: lista,
			agora: new Date().toISOString(),
			recorte: {
				triagem: null,
				atribuicao: null,
				origem: null,
				credito: null,
				prazo: vencendo ? 'VENCENDO' : null,
				ordem: 'RECENTES',
			},
		})
	})
	return pedidos
}

/** Dez leads da B02, todos CONTATO_REALIZADO sem cliente: principal "Liberar" (abre um diálogo) e o ⋯. */
const LEADS_D_CORRETOR = Array.from({ length: 10 }, (_, k) => ({
	...leadDoCorretor(`e${k + 1}`, nomeD(k + 1), 'CONTATO_REALIZADO'),
	podeLiberar: true,
}))

async function lerOCorretorD(page: Page) {
	await page.route(new RegExp(`^${API}/hub/corretor/leads(\\?.*)?$`), route =>
		json(route, {
			contagem: { ...CONTAGEM_DO_CORRETOR, TODOS: 10, CONTATO_REALIZADO: 10 },
			pagina: { atual: 1, porPagina: 20, total: 10 },
			ordem: 'RECENTES',
			leads: LEADS_D_CORRETOR,
			agora: new Date().toISOString(),
			enviados: [],
		}),
	)
}

/** Entra, lê a lista e espera as 10 linhas e o fim da abertura (a splash cobre a tela por um instante). */
async function abrirListaD(page: Page, papel: 'A02' | 'B02', largura: number, altura: number) {
	await page.setViewportSize({ width: largura, height: altura })
	let pedidos: URLSearchParams[] = []
	if (papel === 'A02') {
		await entrarComoGerente(page)
		pedidos = await lerAGerenteComPrazo(page, LEADS_D)
	} else {
		await entrarComoCorretor(page)
		await lerOCorretorD(page)
	}
	await page.goto(papel === 'A02' ? '/dwhub/leads/lista' : '/dwhub/leads')
	await expect(linhas(page)).toHaveCount(10)
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	return pedidos
}

const gatilhoD = (page: Page, i: number) =>
	linhas(page)
		.filter({ hasText: nomeD(i) })
		.getByRole('button', { name: `Mais ações para ${nomeD(i)}` })

test('a aba Vencendo o prazo, clicada, chama a API com prazo', async ({ page }) => {
	const pedidos = await abrirListaD(page, 'A02', 1440, 900)
	const aba = page.getByRole('tab', { name: /^Vencendo o prazo/ })
	await expect(aba).toHaveAttribute('aria-selected', 'false')
	// a aba é a 2ª, logo depois de "Todos"
	await expect(page.getByRole('tab').nth(1)).toHaveText(/^Vencendo o prazo/)

	await clicar(aba)
	await expect(aba).toHaveAttribute('aria-selected', 'true')
	await expect.poll(() => new URL(page.url()).searchParams.get('estado')).toBe('VENCENDO')
	// a lista mudou: só os três que vencem o prazo
	await expect(linhas(page)).toHaveCount(3)
	for (const i of [3, 6, 9]) await expect(linhas(page).filter({ hasText: nomeD(i) })).toHaveCount(1)
	// a chamada leva `prazo=VENCENDO` e nenhum `estado`
	const ultimo = pedidos.at(-1)
	expect(ultimo?.get('prazo'), 'o prazo da última chamada').toBe('VENCENDO')
	expect(ultimo?.has('estado'), 'a chamada leva estado').toBe(false)

	// e "Todos" desfaz: a lista inteira, sem o `prazo` na chamada
	await clicar(page.getByRole('tab', { name: /^Todos/ }))
	await expect(linhas(page)).toHaveCount(10)
	await expect.poll(() => new URL(page.url()).searchParams.get('estado')).toBeNull()
	await expect.poll(() => pedidos.at(-1)?.has('prazo'), 'a chamada de Todos leva prazo').toBe(false)
})

test('a aba Vencendo o prazo vazia diz "Nenhum lead vencendo o prazo."', async ({ page }) => {
	await entrarComoGerente(page)
	await lerAGerenteComPrazo(
		page,
		LEADS_D.map(l => ({ ...l, vencendoOPrazo: false })),
	)
	await page.goto('/dwhub/leads/lista')
	await expect(linhas(page)).toHaveCount(10)
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	const aba = page.getByRole('tab', { name: /^Vencendo o prazo/ })
	await clicar(aba)
	await expect(aba).toHaveAttribute('aria-selected', 'true')
	await expect(linhas(page)).toHaveCount(0)
	await expect(page.getByText('Nenhum lead vencendo o prazo.', { exact: true })).toBeVisible()
})

for (const papel of ['A02', 'B02'] as const) {
	test(`${papel}: o "Follow-up mensal" do cabeçalho vai ao follow-up sem recarregar a página`, async ({
		page,
	}) => {
		await page.route(`${API}/follow-ups`, route =>
			json(route, { itens: [], contagem: { total: 0, hoje: 0, atrasados: 0 } }),
		)
		await abrirListaD(page, papel, 1440, 900)
		const link = page.getByRole('link', { name: 'Follow-up mensal', exact: true })
		await expect(link).toHaveAttribute('href', '/dwhub/follow-ups')
		// o cabeçalho da página, e não a lista
		await expect(
			page.locator('.dwhub-lista-da-tela').getByRole('link', { name: 'Follow-up mensal' }),
		).toHaveCount(0)
		// a marca some se o documento carregar de novo
		await page.evaluate(() => {
			;(window as unknown as { __marcaD2c: number }).__marcaD2c = 1
		})
		await clicar(link)
		await expect(page).toHaveURL(/\/dwhub\/follow-ups$/)
		await expect(page.getByText('Nenhum cliente em follow-up agora.')).toBeVisible()
		expect(
			await page.evaluate(() => (window as unknown as { __marcaD2c?: number }).__marcaD2c),
			'a página recarregou',
		).toBe(1)
	})
}

test('a 1440 o cabeçalho preso fica em y=0 ao rolar e não cobre a primeira linha visível', async ({
	page,
}) => {
	await abrirListaD(page, 'A02', 1440, 600)
	const thead = page.locator('.dwhub-lista-da-tela-cartao thead')
	const caixa = async (alvo: Locator) => {
		const c = await alvo.boundingBox()
		if (!c) throw new Error('sem caixa')
		return c
	}
	/** Quem está no centro de cada linha tem de ser a própria linha: o `thead` por cima seria o achado. */
	const linhasNoCentro = () =>
		linhas(page).evaluateAll(els =>
			els.map(el => {
				const r = el.getBoundingClientRect()
				const topo = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
				return {
					y: r.y,
					doThead: !!topo?.closest('thead'),
					propria: !!topo && el.contains(topo),
					naJanela: r.y + r.height / 2 >= 0 && r.y + r.height / 2 <= window.innerHeight,
				}
			}),
		)

	// no topo da página o `thead` fica no lugar dele, acima da primeira linha
	const antes = await linhasNoCentro()
	const theadNoTopo = await caixa(thead)
	expect(antes[0]?.y, 'a 1ª linha começa abaixo do thead').toBeGreaterThanOrEqual(
		theadNoTopo.y + theadNoTopo.height - 1,
	)

	// rola a página até o início do cartão passar do topo: o `thead` prende
	const cartaoY = (await caixa(page.locator('.dwhub-lista-da-tela-cartao'))).y
	await page.evaluate(d => window.scrollBy(0, d), cartaoY + 120)
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100)
	await expect.poll(async () => (await caixa(thead)).y).toBeCloseTo(0, 0)
	const preso = await caixa(thead)
	const depois = await linhasNoCentro()
	const primeiraVisivel = depois.find(l => l.naJanela && l.y >= preso.y + preso.height - 1)
	expect(primeiraVisivel, 'há uma linha visível abaixo do thead').toBeDefined()
	expect(primeiraVisivel?.propria, 'o centro da 1ª linha visível é a própria linha').toBe(true)
	expect(primeiraVisivel?.doThead, 'o thead cobre a 1ª linha visível').toBe(false)
	// o que passa por baixo do `thead` fica escondido por ele: há uma linha cortada pelo topo da janela
	expect(depois.some(l => l.y < preso.y + preso.height - 1 && l.y + 20 > 0)).toBe(true)
})

test('a 1440 o cabeçalho preso não cobre o menu ⋯ aberto', async ({ page }) => {
	// a janela baixa faz o menu abrir para cima, e ele passa pelo lugar do `thead` preso
	await abrirListaD(page, 'A02', 1440, 260)
	const thead = page.locator('.dwhub-lista-da-tela-cartao thead')
	const gatilho = gatilhoD(page, 6)
	await gatilho.scrollIntoViewIfNeeded()

	// a altura do menu, medida aberto
	await gatilho.click()
	const menu = page.getByRole('menu', { name: `Mais ações para ${nomeD(6)}` })
	await expect(menu).toBeVisible()
	const altura = (await menu.boundingBox())?.height ?? 0
	expect(altura, 'o menu tem altura').toBeGreaterThan(60)
	await page.keyboard.press('Escape')
	await expect(menu).toHaveCount(0)

	// põe o ⋯ a `altura + 12` px do topo: o menu cabe para cima, e a borda de cima dele fica sob o `thead`
	const y = (await gatilho.boundingBox())?.y ?? 0
	await page.evaluate(d => window.scrollBy(0, d), y - (altura + 12))
	await expect
		.poll(async () => Math.abs(((await gatilho.boundingBox())?.y ?? 0) - (altura + 12)))
		.toBeLessThan(1)
	await clicar(gatilho)
	await expect(menu).toBeVisible()

	const caixaDoThead = await thead.boundingBox()
	const caixaDoMenu = await menu.boundingBox()
	if (!caixaDoThead || !caixaDoMenu) throw new Error('o thead e o menu têm de estar na página')
	expect(caixaDoThead.y, 'o thead preso fica em y=0').toBeCloseTo(0, 0)
	expect(caixaDoMenu.y, 'o menu passa pelo lugar do thead (sem isso a prova é vazia)').toBeLessThan(
		caixaDoThead.y + caixaDoThead.height - 4,
	)

	// o centro de cada item é o próprio item, e não o thead por cima
	const itens = menu.getByRole('menuitem')
	await expect(itens).toHaveCount(3)
	const quem = await itens.evaluateAll(els =>
		els.map(el => {
			const r = el.getBoundingClientRect()
			const topo = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
			return topo && el.contains(topo) ? 'ele' : `outro: ${topo?.tagName} ${topo?.className}`
		}),
	)
	expect(quem, 'o elemento no centro de cada item do menu').toEqual(['ele', 'ele', 'ele'])

	// o clique no item que fica sob o `thead` chega nele: o menu fecha e o diálogo da ação abre
	await expect(itens.first()).toHaveText('Triar')
	await itens.first().click()
	await expect(menu).toHaveCount(0)
	// a janela de 260 px é baixa demais para o diálogo aparecer inteiro: aqui basta que o diálogo da ação exista
	await expect(page.getByRole('dialog', { name: 'Triar lead' })).toHaveCount(1)
})

for (const largura of [901, 920, 960, 1024]) {
	for (const papel of ['A02', 'B02'] as const) {
		const rolagem =
			papel === 'B02' ? 'a tabela rola de lado no cartão' : 'o cartão rola de lado se a tabela passar'
		test(`${papel} a ${largura} px ${rolagem}, o thead não prende e a ação e o ⋯ da 1ª linha chegam à vista`, async ({
			page,
		}) => {
			await abrirListaD(page, papel, largura, 500)
			const cartao = page.locator('.dwhub-lista-da-tela-cartao')
			const thead = cartao.locator('thead')

			// o cartão é quem rola de lado (a página não); a B02 tem a tabela de 925 px, que passa do cartão até 960 px.
			// A A02 não tem largura mínima: a tabela encolhe, e `rola`/`cabe` ficam na anotação do teste (achado).
			const medida = await cartao.evaluate(el => ({
				rola: el.scrollWidth,
				cabe: el.clientWidth,
				overflowX: getComputedStyle(el).overflowX,
			}))
			test.info().annotations.push({
				type: 'medida',
				description: `${papel} a ${largura} px: o cartão tem ${medida.cabe} px e a tabela ${medida.rola} px`,
			})
			expect(medida.overflowX).toBe('auto')
			if (papel === 'B02' && largura <= 960) {
				expect(medida.rola, `o cartão rola de lado a ${largura} px`).toBeGreaterThan(medida.cabe)
			}
			const documento = await page.evaluate(() => ({
				rola: document.documentElement.scrollWidth,
				cabe: document.documentElement.clientWidth,
				// quem passa da borda da janela e não está dentro de um contêiner que recorta ou rola
				passam: [...document.body.querySelectorAll('*')]
					.filter(el => {
						const r = el.getBoundingClientRect()
						if (r.width === 0 || r.right <= document.documentElement.clientWidth + 1) return false
						for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
							const o = getComputedStyle(p)
							if (/(auto|scroll|hidden|clip)/.test(o.overflowX)) return false
						}
						return true
					})
					.slice(0, 4)
					.map(
						el =>
							`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} →${Math.round(el.getBoundingClientRect().right)}`,
					),
			}))
			// `soft`: se a página rola (as sete abas da A02 com a aba nova), o resto da prova ainda roda
			expect
				.soft(documento.rola, `a página rola de lado (passam da borda: ${documento.passam.join(' | ')})`)
				.toBeLessThanOrEqual(documento.cabe)

			// o `thead` não prende (D-14): posição comum, e ele sobe com a página
			expect(await thead.evaluate(el => getComputedStyle(el).position)).not.toBe('sticky')
			const topoDoThead = (await thead.boundingBox())?.y ?? 0
			await page.evaluate(d => window.scrollBy(0, d), topoDoThead + 80)
			await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(60)
			const rolou = await page.evaluate(() => window.scrollY)
			// preso, o thead ficaria em y=0; solto, ele sobe exatamente o quanto a página rolou
			await expect
				.poll(async () => Math.abs(((await thead.boundingBox())?.y ?? 0) - (topoDoThead - rolou)))
				.toBeLessThan(1)
			expect(rolou, 'a página rolou além do thead (preso, ele ficaria em y=0)').toBeGreaterThanOrEqual(
				topoDoThead + 40,
			)
			await page.evaluate(() => window.scrollTo(0, 0))
			// a janela alta: o botão flutuante do canto não cobre a 1ª linha (a prova de clique é do controle, e não dele)
			await page.setViewportSize({ width: largura, height: 1000 })

			// rola o cartão até o fim: o botão da ação e o ⋯ da 1ª linha ficam dentro dele, e recebem o clique
			await cartao.evaluate(el => {
				el.scrollLeft = el.scrollWidth
			})
			const primeira = linhas(page).first()
			const cheio = primeira.locator('button[data-destaque="true"]')
			const gatilho = primeira.getByRole('button', { name: /^Mais ações para / })
			const caixaDoCartao = await cartao.boundingBox()
			if (!caixaDoCartao) throw new Error('o cartão tem de estar na página')
			for (const [nome, alvo] of [
				['o botão da ação', cheio],
				['o ⋯', gatilho],
			] as const) {
				await expect(alvo).toBeVisible()
				const c = await alvo.boundingBox()
				if (!c) throw new Error(`${nome} sem caixa`)
				expect(c.x, `${nome} cortado à esquerda`).toBeGreaterThanOrEqual(caixaDoCartao.x - 0.5)
				expect(c.x + c.width, `${nome} cortado à direita`).toBeLessThanOrEqual(
					caixaDoCartao.x + caixaDoCartao.width + 0.5,
				)
			}
			await clicar(gatilho)
			await expect(gatilho).toHaveAttribute('aria-expanded', 'true')
			await expect(page.getByRole('menu')).toBeVisible()
			await page.keyboard.press('Escape')
			await expect(page.getByRole('menu')).toHaveCount(0)
			await clicar(cheio)
			await expect(page.getByRole('dialog')).toBeVisible()
		})
	}
}

// A tela de falha da A02 é outra `<Abas>` (`gerente/Leads.tsx`, a de `erro`): sem leitura não há `recorte`, e a aba "Vencendo o
// prazo" fica à vista só porque a URL escolheu `estado=VENCENDO`. São as sete abas, agora sem as contagens.
for (const largura of [901, 920, 960, 1024]) {
	test(`A02 a ${largura} na falha da leitura as abas não fazem a página rolar de lado`, async ({ page }) => {
		await page.setViewportSize({ width: largura, height: 700 })
		await entrarComoGerente(page)
		await page.route(/\/hub\/(dono|gerente)\/leads(\?.*)?$/, route =>
			route.fulfill({ status: 500, body: '' }),
		)
		await page.goto('/dwhub/leads/lista?estado=VENCENDO')
		await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
		await expect(barra(page)).toBeVisible()
		// sem as sete abas a prova seria vazia
		await expect(barra(page).getByRole('tab')).toHaveCount(7)
		const medida = await page.evaluate(() => {
			const lista = document.querySelector('.dwhub-abas-lista')
			return {
				rola: document.documentElement.scrollWidth,
				cabe: document.documentElement.clientWidth,
				lista: lista ? `${lista.scrollWidth} px de abas em ${lista.clientWidth} px` : 'sem lista',
			}
		})
		test
			.info()
			.annotations.push({ type: 'medida', description: `A02 a ${largura} px na falha: ${medida.lista}` })
		expect(medida.rola, `a página rola de lado (a lista: ${medida.lista})`).toBeLessThanOrEqual(medida.cabe)
	})
}
