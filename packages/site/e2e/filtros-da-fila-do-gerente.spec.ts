import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 72 · Filtros e etiquetas da fila do Gerente: a A02 filtra pela triagem e pela atribuição, e a
 * carteira (A03) ganha a etiqueta do crédito e o filtro de quem espera a análise. Os filtros moram na URL,
 * vão à API e só aparecem quando a API diz que os aplica (`recorte`): a de antes os ignoraria calada.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const horasAtras = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString()

async function entrarComoGerente(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }),
	)
	await page.route(/\/hub\/(dono|gerente)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
}

const lead = (id: string, cliente: string, extra: object = {}) => ({
	id,
	clienteId: null,
	cliente,
	cpf: null,
	corretor: null,
	corretorId: null,
	motivoDoBloqueio: null,
	esperandoDesdeEm: horasAtras(5),
	estado: 'NOVO',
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

const FILA = {
	indicadores: {
		naFila: 2,
		novosNaSemana: 2,
		contatoPendente: 0,
		vencendoOPrazo: 0,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: 0,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 2, NOVO: 2, CONTATO_PENDENTE: 0, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	corretores: [],
	correspondentes: [],
	paraEnviar: [],
	leads: [lead('l1', 'Ana Não Triada'), lead('l2', 'Bruno Triado', { triagem: 'NOME_SUJO' })],
	agora: new Date().toISOString(),
}

/** Responde a A02 e guarda cada caminho pedido; `comRecorte` é a API desta task. */
async function fila(page: Page, comRecorte: boolean) {
	const pedidos: string[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(`${url.pathname}${url.search}`)
		const triagem = url.searchParams.get('triagem')
		const atribuicao = url.searchParams.get('atribuicao')
		const leads = triagem === 'NAO_TRIADO' ? FILA.leads.filter(l => !l.triagem) : FILA.leads
		return json(route, {
			...FILA,
			leads,
			contagem: { ...FILA.contagem, TODOS: leads.length, NOVO: leads.length },
			...(comRecorte ? { recorte: { triagem, atribuicao } } : {}),
		})
	})
	return pedidos
}

const linhas = (page: Page) => page.locator('.dwhub-tabela-linha')

/** O botão "Filtrar (n)" da barra (125-A3): um só para todas as dimensões, que abre o painel "Filtros". */
const filtrar = (page: Page) => page.locator('[data-slot="filtrar"]')

/** Abre o painel, escolhe a opção (vale na hora, D-12) e fecha o painel. */
async function escolherNoPainel(page: Page, opcao: string) {
	await filtrar(page).click()
	const painel = page.getByRole('dialog', { name: 'Filtros' })
	await painel.getByText(opcao, { exact: true }).click()
	await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
	await expect(painel).toHaveCount(0)
}

test('a A02 filtra pela triagem e pela atribuição, na URL e na API, e o recarregar mantém', async ({
	page,
}) => {
	await entrarComoGerente(page)
	const pedidos = await fila(page, true)
	await page.goto('/dwhub/leads/lista')
	await expect(linhas(page)).toHaveCount(2)

	await escolherNoPainel(page, 'Não triado')
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista\?triagem=NAO_TRIADO$/)
	await expect.poll(() => pedidos.at(-1)).toBe('/hub/dono/leads?triagem=NAO_TRIADO&ordem=RECENTES&pagina=1')
	await expect(linhas(page)).toHaveCount(1)
	await expect(page.getByRole('tab', { name: /Todos/ })).toContainText('1')
	await expect(filtrar(page)).toContainText('Filtrar (1)')
	await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()

	await escolherNoPainel(page, 'Aguardando aceite')
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista\?triagem=NAO_TRIADO&atribuicao=AGUARDANDO_ACEITE$/)
	await expect
		.poll(() => pedidos.at(-1))
		.toBe('/hub/dono/leads?triagem=NAO_TRIADO&atribuicao=AGUARDANDO_ACEITE&ordem=RECENTES&pagina=1')

	await page.reload()
	await expect(filtrar(page)).toContainText('Filtrar (2)')
	await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()
	await expect(
		page.getByRole('button', { name: 'Tirar o filtro Atribuição: Aguardando aceite' }),
	).toBeVisible()

	// o ✕ do chip tira o filtro da URL e da API
	await page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' }).click()
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista\?atribuicao=AGUARDANDO_ACEITE$/)
	await expect(filtrar(page)).toContainText('Filtrar (1)')
})

/**
 * Num aparelho lento a primeira troca ainda não chegou à URL quando a segunda sai, e a segunda apagava a
 * primeira (#408). Os dois cliques no mesmo tick fazem isso em qualquer máquina.
 */
test('duas trocas antes de a primeira chegar à URL: valem as duas', async ({ page }) => {
	await entrarComoGerente(page)
	const pedidos: string[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(url.pathname + url.search)
		const ordem = url.searchParams.get('ordem') === 'ANTIGOS' ? 'ANTIGOS' : 'RECENTES'
		return json(route, {
			...FILA,
			recorte: { triagem: null, atribuicao: null, origem: null, credito: null, ordem },
		})
	})
	await page.goto('/dwhub/leads/lista')
	await expect(page.locator('[data-slot="ordem-da-lista"] button')).toBeVisible()

	await page.evaluate(() => {
		const aba = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(e =>
			e.textContent?.includes('Novo'),
		)
		aba?.click()
		document.querySelector<HTMLElement>('[data-slot="ordem-da-lista"] button')?.click()
	})

	await expect.poll(() => pedidos.at(-1)).toBe('/hub/dono/leads?estado=NOVO&ordem=ANTIGOS&pagina=1')
})

/**
 * Task 95 (reunião de 08/10) e o botão de 17/11 (pedido da Jhulyenne): a A02 abre pelos mais recentes, e o botão
 * "Mais recentes / Mais antigos", ao lado da busca, inverte com um clique. A ordem vai sempre à API, que ordena; a
 * URL só guarda a que não é a padrão. O botão só aparece quando a leitura diz a ordem que aplicou (`recorte.ordem`).
 */
test('a A02 abre pelos mais recentes, o botão inverte, na URL e na API, e o recarregar mantém', async ({
	page,
}) => {
	await entrarComoGerente(page)
	const pedidos: string[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(`${url.pathname}${url.search}`)
		const ordem = url.searchParams.get('ordem') === 'ANTIGOS' ? 'ANTIGOS' : 'RECENTES'
		return json(route, {
			...FILA,
			leads: ordem === 'ANTIGOS' ? [...FILA.leads].reverse() : FILA.leads,
			recorte: { triagem: null, atribuicao: null, origem: null, credito: null, ordem },
		})
	})
	const botao = page.locator('[data-slot="ordem-da-lista"] button')
	await page.goto('/dwhub/leads/lista')
	await expect.poll(() => pedidos.at(-1)).toBe('/hub/dono/leads?ordem=RECENTES&pagina=1')
	await expect(linhas(page).first()).toContainText('Ana Não Triada')
	await expect(botao).toHaveText('Mais recentes')
	await expect(page.getByText('Mais recentes primeiro')).toBeVisible()
	await expect(page.getByRole('button', { name: 'Ordenar a fila' })).toHaveCount(0)

	await botao.click()
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista\?ordem=ANTIGOS$/)
	await expect.poll(() => pedidos.at(-1)).toBe('/hub/dono/leads?ordem=ANTIGOS&pagina=1')
	await expect(linhas(page).first()).toContainText('Bruno Triado')
	await expect(botao).toHaveText('Mais antigos')
	await expect(page.getByText('Mais antigos primeiro')).toBeVisible()

	await page.reload()
	await expect(botao).toHaveText('Mais antigos')

	await botao.click()
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
	await expect(botao).toHaveText('Mais recentes')
})

/** Site antes da API: sem o `recorte` na leitura, a API ignora os filtros, e a tela não os oferece. */
test('com a API de antes, a A02 não oferece os filtros que ela ignoraria', async ({ page }) => {
	await entrarComoGerente(page)
	await fila(page, false)
	await page.goto('/dwhub/leads/lista?triagem=NAO_TRIADO')
	await expect(linhas(page)).toHaveCount(1)

	await expect(filtrar(page)).toHaveCount(0)
	await expect(page.locator('[data-slot="ordem-da-lista"]')).toHaveCount(0)
})

/**
 * Review da #192: a lista filtrada não é a fila. Com o "Enviar lead" aberto em `?triagem=NAO_TRIADO`, outro
 * Gerente tria o lead: a releitura o tira da lista, mas ele continua na fila e pode ser enviado. O diálogo
 * fechava dizendo "saiu da fila ou já foi enviado", as duas coisas falsas.
 */
test('o lead triado por outro Gerente sai da lista filtrada, e o "Enviar lead" aberto fica', async ({
	page,
}) => {
	await page.clock.install()
	await entrarComoGerente(page)
	const RAFAEL = '22222222-2222-4222-8222-222222222222'
	let triado = false
	let leituras = 0
	const envios: unknown[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		leituras++
		const url = new URL(route.request().url())
		const triagem = url.searchParams.get('triagem')
		const todos = [lead('l1', 'Ana Não Triada', triado ? { triagem: 'NOME_LIMPO' } : {})]
		const leads = triagem === 'NAO_TRIADO' ? todos.filter(l => !l.triagem) : todos
		return json(route, {
			...FILA,
			paraEnviar: [{ id: RAFAEL, nome: 'Rafael Lima', email: 'rafael@dwimoveisjp.com.br' }],
			leads,
			contagem: { ...FILA.contagem, TODOS: leads.length, NOVO: leads.length },
			agora: new Date(Date.now()).toISOString(),
			recorte: { triagem, atribuicao: null },
		})
	})
	await page.route(`${API}/leads/l1/envios`, route => {
		envios.push(route.request().postDataJSON())
		return json(route, { envioId: 'e1', expiraEm: new Date(Date.now() + 5 * 60_000).toISOString() }, 201)
	})

	await page.goto('/dwhub/leads/lista?triagem=NAO_TRIADO')
	await linhas(page).first().getByRole('button', { name: 'Enviar' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Enviar lead' })
	await expect(dialogo).toBeVisible()

	// outro Gerente triou o lead; a releitura do intervalo o tira da lista filtrada
	triado = true
	const antes = leituras
	await page.clock.fastForward(30_000)
	await expect.poll(() => leituras).toBeGreaterThan(antes)
	await expect(page.getByText('Nenhum lead com esses filtros.')).toBeVisible()

	await expect(dialogo).toBeVisible()
	await expect(dialogo).toContainText('Ana Não Triada · sem corretor')
	await expect(page.getByText('Este lead mudou: saiu da fila ou já foi enviado a um corretor.')).toHaveCount(
		0,
	)

	await dialogo.getByText('Rafael Lima · rafael@dwimoveisjp.com.br').click()
	await dialogo.getByRole('button', { name: 'Enviar lead' }).click()
	await expect(dialogo).toHaveCount(0)
	// o envio leva o responsável que o diálogo mostra: "sem corretor" (segundo review da #192)
	expect(envios).toEqual([{ corretorId: RAFAEL, responsavelEsperadoId: null }])
	await expect(page.getByRole('status').filter({ hasText: 'Lead enviado a Rafael Lima' })).toBeVisible()
})

/**
 * Segundo review da #192: o diálogo aberto numa lista filtrada fica com a linha guardada. Outro Gerente
 * envia Ana a Bia, que aceita: ela sai de `?atribuicao=SEM_CORRETOR` com a responsável nova, e o diálogo
 * seguia dizendo "sem corretor" — escolher Carla redistribuía, calado, o lead de Bia. O envio leva o
 * responsável que o diálogo mostra, a API recusa com `RESPONSAVEL_MUDOU`, e o diálogo fecha com o motivo.
 */
test('o lead que ganhou corretor com o "Enviar lead" aberto: a API recusa e o diálogo fecha com o motivo', async ({
	page,
}) => {
	await page.clock.install()
	await entrarComoGerente(page)
	const BIA = '66666666-6666-4666-8666-666666666666'
	const CARLA = '77777777-7777-4777-8777-777777777777'
	let aceito = false
	let leituras = 0
	const envios: { corretorId: string; responsavelEsperadoId?: string | null }[] = []
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		leituras++
		const url = new URL(route.request().url())
		const atribuicao = url.searchParams.get('atribuicao')
		const todos = [lead('l1', 'Ana Sem Corretor', aceito ? { corretor: 'Bia Souza', corretorId: BIA } : {})]
		const leads = atribuicao === 'SEM_CORRETOR' ? todos.filter(l => !l.corretorId) : todos
		return json(route, {
			...FILA,
			paraEnviar: [
				{ id: BIA, nome: 'Bia Souza', email: 'bia@dwimoveisjp.com.br' },
				{ id: CARLA, nome: 'Carla Dias', email: 'carla@dwimoveisjp.com.br' },
			],
			leads,
			contagem: { ...FILA.contagem, TODOS: leads.length, NOVO: leads.length },
			agora: new Date(Date.now()).toISOString(),
			recorte: { triagem: null, atribuicao },
		})
	})
	await page.route(`${API}/leads/l1/envios`, route => {
		const corpo = route.request().postDataJSON()
		envios.push(corpo)
		// a API desta correção: o responsável de agora (Bia) não é o que o diálogo mostrava
		const responsavel = aceito ? BIA : null
		if (corpo.responsavelEsperadoId !== undefined && corpo.responsavelEsperadoId !== responsavel)
			return json(route, { error: 'RESPONSAVEL_MUDOU' }, 409)
		return json(route, { envioId: 'e1', expiraEm: new Date(Date.now() + 5 * 60_000).toISOString() }, 201)
	})

	await page.goto('/dwhub/leads/lista?atribuicao=SEM_CORRETOR')
	await linhas(page).first().getByRole('button', { name: 'Enviar' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Enviar lead' })
	await expect(dialogo).toContainText('Ana Sem Corretor · sem corretor')

	// outro Gerente enviou Ana a Bia, que aceitou; a releitura do intervalo a tira da lista filtrada
	aceito = true
	const antes = leituras
	await page.clock.fastForward(30_000)
	await expect.poll(() => leituras).toBeGreaterThan(antes)
	await expect(page.getByText('Nenhum lead com esses filtros.')).toBeVisible()
	await expect(dialogo).toBeVisible()

	await dialogo.getByText('Carla Dias · carla@dwimoveisjp.com.br').click()
	await dialogo.getByRole('button', { name: 'Enviar lead' }).click()

	await expect(dialogo).toHaveCount(0)
	expect(envios).toEqual([{ corretorId: CARLA, responsavelEsperadoId: null }])
	await expect(page.getByText('Este lead mudou de corretor enquanto o diálogo estava aberto.')).toBeVisible()
	await expect(page.getByRole('status').filter({ hasText: 'Lead enviado' })).toHaveCount(0)
})

/**
 * Matriz de estados da 125-A: a leitura que falha traz o erro de sempre com a barra acima dele. O chip do filtro
 * que a URL escolheu fica à vista para desfazer, o painel diz que não deu para contar, e o esqueleto de antes (a
 * primeira leitura) segue sem a barra.
 */
test('a leitura que falha mantém a barra e o chip para desfazer o filtro', async ({ page }) => {
	await entrarComoGerente(page)
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => route.fulfill({ status: 502, body: 'Bad Gateway' }))
	await page.goto('/dwhub/leads/lista?triagem=NAO_TRIADO')

	await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
	await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
	await expect(filtrar(page)).toContainText('Filtrar (1)')
	await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()

	await filtrar(page).click()
	const painel = page.getByRole('dialog', { name: 'Filtros' })
	await expect(painel).toContainText('Não foi possível contar')
	await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
	await expect(painel).toHaveCount(0)

	// desfazer o filtro pelo chip: a URL volta à fila inteira, mesmo com a leitura ainda falhando
	await page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' }).click()
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
	await expect(page.getByRole('button', { name: /^Tirar o filtro/ })).toHaveCount(0)
})

/**
 * A fila que lê bem e, com a triagem escolhida, falha: o filtro que a pessoa acabou de pôr derruba a leitura. A barra
 * é a mesma nos dois estados (a fila e a falha), então o que estava aberto e o foco ficam.
 */
async function filaQueFalhaComATriagem(page: Page) {
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		if (url.searchParams.get('triagem')) return route.fulfill({ status: 502, body: 'Bad Gateway' })
		return json(route, { ...FILA, recorte: { triagem: null, atribuicao: null } })
	})
}

test('a leitura que falha com o painel aberto mantém o painel e diz Não foi possível contar', async ({
	page,
}) => {
	await entrarComoGerente(page)
	await filaQueFalhaComATriagem(page)
	await page.goto('/dwhub/leads/lista')
	await expect(linhas(page)).toHaveCount(2)

	await filtrar(page).click()
	const painel = page.getByRole('dialog', { name: 'Filtros' })
	await expect(painel).toBeVisible()
	// o nó do painel de agora: se a barra remontar, o painel que sobra é outro (ou nenhum)
	await painel.evaluate(el => {
		el.dataset.marca = 'o-mesmo'
	})
	await painel.getByText('Não triado', { exact: true }).click()

	// a leitura do recorte novo falha com o painel aberto: o erro aparece sob a barra, e o painel fica
	await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
	await expect(painel).toBeVisible()
	await expect(painel).toHaveAttribute('data-marca', 'o-mesmo')
	await expect(painel).toContainText('Não foi possível contar')
	await expect(painel.getByRole('radio', { name: 'Não triado' })).toBeChecked()
	await expect(painel.getByRole('radio', { name: 'Não triado' })).toBeFocused()
	await expect(filtrar(page)).toHaveAttribute('aria-expanded', 'true')
	await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()

	// e o painel segue funcionando: desfazer a escolha por ele traz a fila de volta, ainda com o painel aberto
	await painel.getByText('Todas as triagens', { exact: true }).click()
	await expect(linhas(page)).toHaveCount(2)
	await expect(painel).toHaveAttribute('data-marca', 'o-mesmo')
	await expect(painel).not.toContainText('Não foi possível contar')
	await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
	await expect(painel).toHaveCount(0)
	await expect(filtrar(page)).toBeFocused()
})

test('o ✕ do chip na tela de erro deixa o foco no Filtrar', async ({ page }) => {
	await entrarComoGerente(page)
	await filaQueFalhaComATriagem(page)
	await page.goto('/dwhub/leads/lista')
	await expect(linhas(page)).toHaveCount(2)

	await escolherNoPainel(page, 'Não triado')
	await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
	const chip = page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })
	await expect(chip).toBeVisible()

	// o ✕ do único chip leva o foco ao "Filtrar", e a fila que volta (a leitura sem filtro está no cache) não o tira de lá
	await chip.click()
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
	await expect(linhas(page)).toHaveCount(2)
	await expect(page.locator('.dwhub-estado-erro')).toHaveCount(0)
	await expect(filtrar(page)).toBeFocused()
})

/**
 * A primeira leitura da tela já traz o filtro da URL e falha: não há fila antes, e o ✕ do chip leva a leitura sem
 * filtro por um `carregando` (ela não está no cache) antes da fila. O `carregando` que vem depois de a barra ter
 * aparecido usa a mesma raiz da falha e da fila, ou a barra remontaria e o foco cairia no `body`.
 */
test('A02 o ✕ do chip quando a primeira leitura falha deixa o foco no Filtrar', async ({ page }) => {
	await entrarComoGerente(page)
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, async route => {
		if (new URL(route.request().url()).searchParams.get('triagem'))
			return route.fulfill({ status: 502, body: 'Bad Gateway' })
		// devagar o bastante para o `carregando` ficar à vista
		await new Promise(resolve => setTimeout(resolve, 600))
		return json(route, { ...FILA, recorte: { triagem: null, atribuicao: null } })
	})
	await page.goto('/dwhub/leads/lista?triagem=NAO_TRIADO')
	await expect(page.locator('.dwhub-estado-erro')).toContainText('Não foi possível carregar esta tela.')
	const chip = page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })
	await expect(chip).toBeVisible()
	// o nó do "Filtrar" de agora: se a barra remontar, o que sobra é outro
	await filtrar(page).evaluate(el => {
		el.dataset.marca = 'o-mesmo'
	})

	await chip.click()
	await expect(page).toHaveURL(/\/dwhub\/leads\/lista$/)
	await expect(filtrar(page)).toBeFocused()
	await expect(linhas(page)).toHaveCount(2)
	await expect(page.locator('.dwhub-estado-erro')).toHaveCount(0)
	await expect(filtrar(page)).toBeFocused()
	await expect(filtrar(page)).toHaveAttribute('data-marca', 'o-mesmo')
})

/** Review da #192: o filtro da URL só aparece escolhido se a leitura diz que o aplicou. */
test('a triagem da URL que a leitura não aplicou não aparece escolhida', async ({ page }) => {
	await entrarComoGerente(page)
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route =>
		json(route, { ...FILA, recorte: { triagem: null, atribuicao: null } }),
	)
	await page.goto('/dwhub/leads/lista?triagem=NAO_TRIADO')
	await expect(linhas(page)).toHaveCount(2)
	await expect(filtrar(page)).toContainText('Filtrar')
	await expect(filtrar(page)).not.toContainText('(')
	await expect(page.getByRole('button', { name: /^Tirar o filtro/ })).toHaveCount(0)
})

/**
 * Segura a resposta da A02 com `triagem=NAO_TRIADO` até o teste soltá-la: a lista do pedido anterior fica à vista, a
 * barra do topo avisa, e é a hora em que a escolha no painel não pode se desfazer. `recorteDaResposta` é o que a API diz
 * ter aplicado quando a resposta chega.
 */
async function filaComARespostaSegura(
	page: Page,
	recorteDaResposta: (triagem: string | null) => { triagem: string | null; atribuicao: string | null },
) {
	let solta: () => void = () => {}
	const soltura = new Promise<void>(resolve => {
		solta = resolve
	})
	const estado = { seguraram: 0 }
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, async route => {
		const triagem = new URL(route.request().url()).searchParams.get('triagem')
		if (triagem === 'NAO_TRIADO') {
			estado.seguraram++
			await soltura
		}
		const leads = triagem === 'NAO_TRIADO' ? FILA.leads.filter(l => !l.triagem) : FILA.leads
		return json(route, {
			...FILA,
			leads,
			contagem: { ...FILA.contagem, TODOS: leads.length, NOVO: leads.length },
			recorte: recorteDaResposta(triagem),
		})
	})
	return { soltar: solta, seguraram: () => estado.seguraram }
}

test('A02 durante a releitura o painel e o chip mostram o filtro escolhido', async ({ page }) => {
	await entrarComoGerente(page)
	const resposta = await filaComARespostaSegura(page, triagem => ({ triagem, atribuicao: null }))
	try {
		await page.goto('/dwhub/leads/lista')
		await expect(linhas(page)).toHaveCount(2)

		await filtrar(page).click()
		const painel = page.getByRole('dialog', { name: 'Filtros' })
		await painel.getByText('Não triado', { exact: true }).click()
		await expect(page).toHaveURL(/\/dwhub\/leads\/lista\?triagem=NAO_TRIADO$/)
		// a resposta do pedido novo está em voo, e a lista de antes segue à vista
		await expect.poll(resposta.seguraram).toBe(1)
		await expect(linhas(page)).toHaveCount(2)

		await expect(painel.getByRole('radio', { name: 'Não triado' })).toBeChecked()
		await expect(painel.getByRole('radio', { name: 'Todas as triagens' })).not.toBeChecked()
		await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
		await expect(painel).toHaveCount(0)
		await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()
		await expect(filtrar(page)).toContainText('Filtrar (1)')
		// e o painel reaberto ainda diz a escolha, sem esperar a resposta
		await filtrar(page).click()
		await expect(painel.getByRole('radio', { name: 'Não triado' })).toBeChecked()
		await painel.getByRole('button', { name: 'Fechar os filtros' }).click()
		await expect(painel).toHaveCount(0)
		await expect(linhas(page)).toHaveCount(2)

		resposta.soltar()
		await expect(linhas(page)).toHaveCount(1)
		await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()
		await expect(filtrar(page)).toContainText('Filtrar (1)')
		await filtrar(page).click()
		await expect(painel.getByRole('radio', { name: 'Não triado' })).toBeChecked()
	} finally {
		resposta.soltar()
	}
})

/**
 * O controle da #192: a escolha que vale durante a releitura é a do pedido em voo; quando a resposta chega dizendo que a
 * API não o aplicou, o eco do `recorte` decide, e a tela volta para "Todas as triagens".
 */
test('A02 a resposta que não aplicou o filtro pedido o desfaz quando chega', async ({ page }) => {
	await entrarComoGerente(page)
	const resposta = await filaComARespostaSegura(page, () => ({ triagem: null, atribuicao: null }))
	try {
		await page.goto('/dwhub/leads/lista')
		await expect(linhas(page)).toHaveCount(2)
		await escolherNoPainel(page, 'Não triado')
		await expect.poll(resposta.seguraram).toBe(1)
		await expect(page.getByRole('button', { name: 'Tirar o filtro Triagem: Não triado' })).toBeVisible()

		resposta.soltar()
		await expect(page.getByRole('button', { name: /^Tirar o filtro/ })).toHaveCount(0)
		await expect(filtrar(page)).not.toContainText('(')
		await filtrar(page).click()
		await expect(
			page.getByRole('dialog', { name: 'Filtros' }).getByRole('radio', { name: 'Todas as triagens' }),
		).toBeChecked()
	} finally {
		resposta.soltar()
	}
})

const cliente = (id: string, nome: string, credito: string | null) => ({
	id,
	nome,
	cpf: '•••.318.•••-••',
	unidade: 'Reserva do Vale · T2 · 704',
	corretor: 'Camila Rocha',
	correspondente: 'Rodrigo Caldas',
	processoId: null,
	atualizadoEm: horasAtras(2),
	etapa: 'FINANCIAMENTO',
	credito,
})

test('a carteira diz o crédito na etapa e filtra a fila de quem espera a análise', async ({ page }) => {
	await entrarComoGerente(page)
	const pedidos: string[] = []
	const todos = [
		cliente('33333333-3333-4333-8333-333333333333', 'Ana Esperando', 'AGUARDANDO_ANALISE'),
		cliente('44444444-4444-4444-8444-444444444444', 'Bruno Recusado', 'NAO_APROVADO'),
		cliente('55555555-5555-4555-8555-555555555555', 'Carla na Caixa', null),
	]
	await page.route(/\/hub\/admin\/clientes(\?.*)?$/, route => {
		const url = new URL(route.request().url())
		pedidos.push(`${url.pathname}${url.search}`)
		const credito = url.searchParams.get('credito')
		const clientes = credito ? todos.filter(c => c.credito === credito) : todos
		return json(route, {
			contagem: {
				TODOS: clientes.length,
				EM_NEGOCIACAO: 0,
				FINANCIAMENTO: clientes.length,
				CONTRATO_ASSINADO: 0,
				SEM_NEGOCIACAO: 0,
			},
			corretores: [],
			clientes,
			recorte: { credito },
		})
	})
	await page.goto('/dwhub/clientes')
	await expect(linhas(page)).toHaveCount(3)

	await expect(linhas(page).filter({ hasText: 'Ana Esperando' })).toContainText('Aguardando análise')
	await expect(linhas(page).filter({ hasText: 'Bruno Recusado' })).toContainText('Crédito não aprovado')
	await expect(linhas(page).filter({ hasText: 'Carla na Caixa' })).toContainText('Financiamento')

	// o crédito é uma dimensão da barra (125-A4): o painel do "Filtrar" e o chip, não mais um seletor no cabeçalho
	await escolherNoPainel(page, 'Aguardando análise de crédito')
	await expect(page).toHaveURL(/\/dwhub\/clientes\?credito=AGUARDANDO_ANALISE$/)
	await expect(
		page.getByRole('button', { name: 'Tirar o filtro Crédito: Aguardando análise de crédito' }),
	).toBeVisible()
	await expect.poll(() => pedidos.at(-1)).toBe('/hub/admin/clientes?credito=AGUARDANDO_ANALISE')
	await expect(linhas(page)).toHaveCount(1)
	await expect(page.getByRole('tab', { name: /Todos/ })).toContainText('1')
})
