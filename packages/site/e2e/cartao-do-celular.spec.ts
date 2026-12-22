import { type Browser, type BrowserContext, expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 125-C1c · Prova do cartão do celular nas quatro listas (C-18, C-19): a A02 (leads do gerente), a B02 (leads do
 * corretor), a D04/A03 (clientes do gerente, `gerente/Clientes.tsx`) e a B04 (clientes do corretor), a 390 e a 768 px.
 * Abaixo de 900 px a `Tabela` com `papel` monta o cartão: 1ª linha título + espera/atualizado à direita, 2ª o estado,
 * 3ª o contexto, e a ação embaixo. A régua é a POSIÇÃO medida no navegador (`getBoundingClientRect`), não o valor
 * de uma propriedade: o teste antigo conferia `flex-direction: column`, que continua verdadeiro com a grade.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const LARGURAS = [390, 768] as const

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const horasAtras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()

// ---------- as quatro leituras de mentira ----------

const CAMILA = '11111111-1111-4111-8111-111111111111'
const MARCIA = '22222222-2222-4222-8222-222222222222'
const CLIENTE = '33333333-3333-4333-8333-333333333333'

const LEAD_BASE = {
	motivoDoBloqueio: null,
	origem: null,
	envio: null,
	podeEnviar: false,
	telefone: null,
	triagem: null,
	triagemDescricao: null,
	triagemDelegadaA: null,
	corretorId: null,
	vencendoOPrazo: false,
}

/**
 * A02. Quatro formas de linha: (1) urgente, com origem, CPF e corretor: Triar cheio e ⋯ com Delegar; (2) a da
 * captura, sem corretor, com WhatsApp: Enviar cheio e ⋯; (3) triagem encerrada, sem CPF nem origem: nenhuma ação (a
 * célula some do cartão) e sem 2ª linha no nome; (4) uma linha comum com o nome longo, que passa a 2 linhas.
 */
const FILA_A02 = {
	indicadores: {
		naFila: 4,
		novosNaSemana: 1,
		contatoPendente: 1,
		vencendoOPrazo: 1,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: 0,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 4, NOVO: 1, CONTATO_PENDENTE: 1, CONTATO_REALIZADO: 1, EM_AVALIACAO: 0, RECUPERADO: 1 },
	corretores: [{ id: CAMILA, nome: 'Camila Rocha' }],
	correspondentes: [{ id: MARCIA, nome: 'Márcia Souza' }],
	paraEnviar: [{ id: CAMILA, nome: 'Camila Rocha', email: 'camila@dwimoveisjp.com.br' }],
	leads: [
		{
			...LEAD_BASE,
			id: 'a1',
			clienteId: CLIENTE,
			cliente: 'Ana Paula Moreira',
			cpf: '•••.318.•••-••',
			corretor: 'Camila Rocha',
			esperandoDesdeEm: horasAtras(24 * 5),
			estado: 'CONTATO_PENDENTE',
			vencendoOPrazo: true,
			origem: 'INSTAGRAM',
		},
		{
			...LEAD_BASE,
			id: 'a2',
			clienteId: null,
			cliente: 'Carla da Captura',
			cpf: null,
			corretor: null,
			esperandoDesdeEm: horasAtras(3),
			estado: 'NOVO',
			podeEnviar: true,
			telefone: '83988887777',
		},
		{
			...LEAD_BASE,
			id: 'a3',
			clienteId: '44444444-4444-4444-8444-444444444444',
			cliente: 'Diego Barros',
			cpf: null,
			corretor: 'Camila Rocha',
			esperandoDesdeEm: horasAtras(24 * 9),
			estado: 'RECUPERADO',
			triagem: 'NOME_LIMPO',
			// o envio aguardando o aceite tira o Enviar; a triagem encerrada, o Triar: a linha fica sem ação
			envio: {
				situacao: 'AGUARDANDO',
				corretor: 'Márcia Souza',
				expiraEm: new Date(Date.now() + 3_600_000).toISOString(),
			},
		},
		{
			...LEAD_BASE,
			id: 'a4',
			clienteId: '55555555-5555-4555-8555-555555555555',
			cliente: 'Roberto Nunes de Albuquerque Cavalcanti Filho',
			cpf: '•••.702.•••-••',
			corretor: 'Camila Rocha',
			esperandoDesdeEm: horasAtras(7),
			estado: 'CONTATO_REALIZADO',
			origem: 'INDICACAO',
		},
	],
}

/**
 * B02. (1) NOVO com ação cheia e ⋯ (Liberar, Informar CPF, Encerrar); (2) CONTATO_PENDENTE com motivo; (3)
 * RECUPERADO sem ação nenhuma (a célula some); (4) SEM_POSSIBILIDADE, sem principal e com o ⋯ (Reabrir).
 */
const FILA_B02 = {
	contagem: {
		TODOS: 4,
		NOVO: 1,
		CONTATO_PENDENTE: 1,
		CONTATO_REALIZADO: 0,
		EM_AVALIACAO: 0,
		RECUPERADO: 1,
		SEM_POSSIBILIDADE: 1,
	},
	leads: [
		{
			id: 'b1',
			clienteId: null,
			cliente: 'Ana Paula Moreira',
			cpf: '•••.318.•••-••',
			motivoDoBloqueio: null,
			esperandoDesdeEm: horasAtras(2),
			estado: 'NOVO',
			podeLiberar: true,
			podeEncerrar: true,
			proximoContato: 'CONTATO_PENDENTE',
			origem: 'INSTAGRAM',
			observacao: null,
		},
		{
			id: 'b2',
			clienteId: 'c2',
			cliente: 'Bruno Carvalho Lima de Albuquerque',
			cpf: '•••.452.•••-••',
			motivoDoBloqueio: 'Restrição no CPF',
			esperandoDesdeEm: horasAtras(30),
			estado: 'CONTATO_PENDENTE',
			podeLiberar: false,
			podeEncerrar: true,
			proximoContato: 'CONTATO_REALIZADO',
			origem: null,
			observacao: null,
		},
		{
			id: 'b3',
			// com cliente, o Informar CPF não vale: a linha recuperada fica sem ação nenhuma
			clienteId: 'c3',
			cliente: 'Carla Menezes Souza',
			cpf: null,
			motivoDoBloqueio: null,
			esperandoDesdeEm: horasAtras(80),
			estado: 'RECUPERADO',
			podeLiberar: false,
			podeEncerrar: false,
			proximoContato: null,
			origem: null,
			observacao: null,
		},
		{
			id: 'b4',
			clienteId: null,
			cliente: 'Diego Ferreira Rocha',
			cpf: '•••.906.•••-••',
			motivoDoBloqueio: null,
			esperandoDesdeEm: horasAtras(5),
			estado: 'SEM_POSSIBILIDADE',
			podeLiberar: false,
			podeEncerrar: false,
			proximoContato: 'NOVO',
			origem: null,
			observacao: null,
		},
	],
}

const clienteDoGerente = (id: string, nome: string, extra: object = {}) => ({
	id,
	nome,
	cpf: '•••.318.•••-••',
	unidade: 'Reserva do Vale · T2 · 704',
	corretor: 'Camila Rocha',
	correspondente: 'Rodrigo Caldas',
	processoId: null,
	atualizadoEm: horasAtras(2),
	etapa: 'FINANCIAMENTO',
	credito: null,
	whatsapp: '83988887777',
	...extra,
})

/**
 * A unidade sem teto de tamanho (`alvoDescrito`): a parte livre da 2ª linha do nome, que tem de quebrar entre as
 * palavras dentro da coluna (125-BC-fix5). A linha que a leva é a `NOME_DA_UNIDADE_LONGA`, a última da carteira.
 */
const UNIDADE_LONGA = 'Residencial Jardim das Acácias do Cabo Branco · Torre B · 1204'
const NOME_DA_UNIDADE_LONGA = 'Helena Prado'

const CARTEIRA_DO_GERENTE = {
	contagem: { TODOS: 4, EM_NEGOCIACAO: 1, FINANCIAMENTO: 2, CONTRATO_ASSINADO: 0, SEM_NEGOCIACAO: 1 },
	corretores: [],
	recorte: { credito: null },
	clientes: [
		clienteDoGerente('g1', 'Ana Paula Moreira'),
		clienteDoGerente('g2', 'Bruno Carvalho Lima de Albuquerque Cavalcanti', {
			etapa: 'NEGOCIACAO_INICIADA',
			correspondente: null,
			unidade: null,
			whatsapp: null,
			atualizadoEm: horasAtras(30),
		}),
		clienteDoGerente('g3', 'Carla Menezes Souza', { etapa: 'SEM_NEGOCIACAO', atualizadoEm: horasAtras(80) }),
		clienteDoGerente('g4', NOME_DA_UNIDADE_LONGA, { unidade: UNIDADE_LONGA, atualizadoEm: horasAtras(100) }),
	],
}

const clienteDoCorretor = (id: string, nome: string, extra: object = {}) => ({
	id,
	nome,
	cpf: '•••.982.•••-••',
	unidade: 'Reserva do Vale · T2 · 704',
	correspondente: 'Rodrigo Caldas',
	atualizadoEm: horasAtras(2),
	etapa: 'DOCUMENTOS',
	telefone: '83988887777',
	negociacaoId: null,
	...extra,
})

const CARTEIRA_DO_CORRETOR = {
	contagem: { TODOS: 4, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 4, SEM_NEGOCIACAO: 0 },
	clientes: [
		clienteDoCorretor('k1', 'Thiago Souza'),
		clienteDoCorretor('k2', 'Marina Souza de Albuquerque Cavalcanti', {
			correspondente: null,
			unidade: null,
			telefone: null,
			atualizadoEm: horasAtras(30),
		}),
		clienteDoCorretor('k3', 'Paulo Henrique Nogueira', { atualizadoEm: horasAtras(80) }),
		// a unidade e o correspondente longos: as duas partes livres da 2ª linha
		clienteDoCorretor('k4', NOME_DA_UNIDADE_LONGA, {
			unidade: UNIDADE_LONGA,
			correspondente: 'Rodrigo Caldas de Albuquerque Cavalcanti Montenegro Neto',
			atualizadoEm: horasAtras(100),
		}),
	],
}

// ---------- as listas ----------

interface Lista {
	codigo: string
	papel: 'GERENTE' | 'CORRETOR'
	/** O que ela mostra além de título, estado e espera. */
	temContexto: boolean
	temAcao: boolean
	linhas: number
	rota: RegExp
	corpo: unknown
	caminho: string
}

const LISTAS: Lista[] = [
	{
		codigo: 'A02',
		papel: 'GERENTE',
		temContexto: true,
		temAcao: true,
		linhas: 4,
		rota: /\/hub\/dono\/leads(\?.*)?$/,
		corpo: FILA_A02,
		caminho: '/dwhub/leads/lista',
	},
	{
		codigo: 'B02',
		papel: 'CORRETOR',
		temContexto: true,
		temAcao: true,
		linhas: 4,
		rota: /\/hub\/corretor\/leads(\?.*)?$/,
		corpo: FILA_B02,
		caminho: '/dwhub/leads',
	},
	{
		codigo: 'D04',
		papel: 'GERENTE',
		temContexto: true,
		temAcao: false,
		linhas: 4,
		rota: /\/hub\/admin\/clientes(\?.*)?$/,
		corpo: CARTEIRA_DO_GERENTE,
		caminho: '/dwhub/clientes',
	},
	{
		codigo: 'B04',
		papel: 'CORRETOR',
		temContexto: false,
		temAcao: false,
		linhas: 4,
		rota: /\/hub\/corretor\/clientes(\?.*)?$/,
		corpo: CARTEIRA_DO_CORRETOR,
		caminho: '/dwhub/clientes',
	},
]

const COM_ACAO = LISTAS.filter(l => l.temAcao)

/** Cada lista numa sessão nova: o login de um papel não vaza para o do outro. Os contextos fecham no fim do teste. */
const abertos: BrowserContext[] = []

async function abrirLista(
	browser: Browser,
	lista: Lista,
	largura: number,
	opcoes: { hasTouch?: boolean } = {},
): Promise<Page> {
	const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, ...opcoes })
	abertos.push(contexto)
	const page = await contexto.newPage()
	await page.setViewportSize({ width: largura, height: 900 })
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: lista.papel }),
	)
	await page.route(/\/hub\/(dono|corretor|correspondente|gerente)\/visao-geral$/, route =>
		route.fulfill({ status: 500, body: '' }),
	)
	await page.route(lista.rota, route => json(route, lista.corpo))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
	await page.goto(lista.caminho)
	await expect(page.locator('.dwhub-tabela-linha')).toHaveCount(lista.linhas, { timeout: 30_000 })
	// a splash da entrada cobre a tela por um instante: o clique de mouse só vale depois dela
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	return page
}

// ---------- a medida ----------

interface Caixa {
	x: number
	y: number
	w: number
	h: number
}

type Papel = 'titulo' | 'estado' | 'contexto' | 'numero' | 'acao'

interface Cartao {
	nome: string
	urgente: boolean
	display: string
	caixa: Caixa
	/** A caixa de cada papel; `null` quando a célula não tem caixa (some do cartão). */
	partes: Record<Papel, Caixa | null>
	/** A caixa do texto do nome, e a da 2ª linha dele (`null` sem ela). */
	nomeDoTitulo: Caixa | null
	segundaLinha: Caixa | null
	gap: number
	rodape: number
	/** Os botões dentro da célula de ação (a célula pode ter caixa e estar sem botão nenhum). */
	botoesNaAcao: number
	rolagem: { cartao: number; cartaoVisivel: number; tabela: number; tabelaVisivel: number }
}

const PAPEIS: Papel[] = ['titulo', 'estado', 'contexto', 'numero', 'acao']

/** Mede os cartões da página na largura atual: tudo vem de `getBoundingClientRect`, nada de propriedade de CSS. */
async function medir(page: Page): Promise<Cartao[]> {
	return page.evaluate(papeis => {
		const caixaDe = (el: Element | Range | null): { x: number; y: number; w: number; h: number } | null => {
			if (!el) return null
			const r = el.getBoundingClientRect()
			if (r.width <= 0 || r.height <= 0) return null
			return { x: r.x, y: r.y, w: r.width, h: r.height }
		}
		return [...document.querySelectorAll<HTMLElement>('tr.dwhub-tabela-linha')].map(linha => {
			const estilo = getComputedStyle(linha)
			const tabela = linha.closest('table') as HTMLElement
			const partes = {} as Record<string, ReturnType<typeof caixaDe>>
			for (const papel of papeis) {
				const celula = linha.querySelector(`:scope > td[data-papel="${papel}"]`)
				partes[papel] = celula ? caixaDe(celula) : null
			}
			const titulo = linha.querySelector(':scope > td[data-papel="titulo"]')
			let nomeDoTitulo: ReturnType<typeof caixaDe> = null
			if (titulo) {
				const andador = document.createTreeWalker(titulo, NodeFilter.SHOW_TEXT)
				for (let no = andador.nextNode(); no; no = andador.nextNode()) {
					if (!no.textContent?.trim()) continue
					const faixa = document.createRange()
					faixa.selectNodeContents(no)
					nomeDoTitulo = caixaDe(faixa)
					break
				}
			}
			return {
				nome: (titulo?.textContent ?? '').trim().slice(0, 40),
				urgente: linha.hasAttribute('data-urgente'),
				display: estilo.display,
				caixa: caixaDe(linha) as { x: number; y: number; w: number; h: number },
				partes,
				nomeDoTitulo,
				segundaLinha: caixaDe(titulo?.querySelector('[data-slot="segunda-linha"]') ?? null),
				gap: Number.parseFloat(estilo.rowGap) || 0,
				botoesNaAcao: linha.querySelectorAll(':scope > td[data-papel="acao"] button').length,
				rodape: Number.parseFloat(estilo.paddingBottom) + Number.parseFloat(estilo.borderBottomWidth),
				rolagem: {
					cartao: linha.scrollWidth,
					cartaoVisivel: linha.clientWidth,
					tabela: tabela.scrollWidth,
					tabelaVisivel: tabela.clientWidth,
				},
			}
		})
	}, PAPEIS) as Promise<Cartao[]>
}

/**
 * O que o toque abriu: o WhatsApp (uma aba nova, interceptada) ou o cliente (a navegação do cartão). Aguarde esta
 * função antes do toque (ela registra a rota do WhatsApp) e aguarde o `resultado` depois dele; a página que abriu o
 * WhatsApp fica em `/dwhub/clientes`.
 */
async function observarOToque(page: Page): Promise<{ resultado: Promise<'whatsapp' | 'cliente'> }> {
	await page
		.context()
		.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, rota =>
			rota.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }),
		)
	const resultado = new Promise<'whatsapp' | 'cliente'>(resolve => {
		page.context().once('page', () => resolve('whatsapp'))
		page.waitForURL(/\/dwhub\/clientes\/[^/]+$/, { timeout: 10_000 }).then(
			() => resolve('cliente'),
			() => undefined,
		)
	})
	return { resultado }
}

const fim = (c: Caixa) => c.y + c.h
const direita = (c: Caixa) => c.x + c.w
const cruza = (a: Caixa, b: Caixa) =>
	a.x < direita(b) - 0.5 && b.x < direita(a) - 0.5 && a.y < fim(b) - 0.5 && b.y < fim(a) - 0.5

const presentes = (c: Cartao) =>
	PAPEIS.flatMap(papel => {
		const caixa = c.partes[papel]
		return caixa ? [[papel, caixa] as const] : []
	})

/** O `scrollWidth` do documento e a janela: a página não rola de lado. */
const paginaRola = (page: Page) =>
	page.evaluate(() => ({
		rolagem: document.documentElement.scrollWidth,
		janela: document.documentElement.clientWidth,
	}))

// ---------- as provas ----------

test.describe('cartao-do-celular', () => {
	test.setTimeout(150_000)

	test.afterEach(async () => {
		await Promise.all(abertos.splice(0).map(c => c.close()))
	})

	test('a ação fica embaixo do título no cartão', async ({ browser }) => {
		const falhas: string[] = []
		for (const lista of COM_ACAO) {
			const page = await abrirLista(browser, lista, LARGURAS[0])
			for (const largura of LARGURAS) {
				await page.setViewportSize({ width: largura, height: 900 })
				const cartoes = await medir(page)
				const comAcao = cartoes.filter(c => c.partes.acao)
				// a prova só vale se há ação para medir
				expect(comAcao.length, `${lista.codigo} a ${largura}: cartões com ação`).toBeGreaterThanOrEqual(2)
				for (const c of comAcao) {
					const acao = c.partes.acao as Caixa
					const titulo = c.partes.titulo as Caixa
					const onde = `${lista.codigo} a ${largura} · ${c.nome}`
					if (acao.y < fim(titulo) - 1)
						falhas.push(`${onde}: a ação (y ${acao.y}) não está abaixo do título (fim ${fim(titulo)})`)
					for (const [papel, caixa] of presentes(c))
						if (papel !== 'acao' && fim(acao) < fim(caixa) - 1)
							falhas.push(`${onde}: a ação termina em ${fim(acao)}, acima de ${papel} (${fim(caixa)})`)
					if (fim(acao) > fim(c.caixa) + 0.5) falhas.push(`${onde}: a ação passa da base do cartão`)
				}
			}
		}
		expect(falhas).toEqual([])
	})

	test('o cartão tem 3 linhas, cada parte na própria vaga, sem cobrir o vizinho', async ({ browser }) => {
		const falhas: string[] = []
		for (const lista of LISTAS) {
			const page = await abrirLista(browser, lista, LARGURAS[0])
			for (const largura of LARGURAS) {
				await page.setViewportSize({ width: largura, height: 900 })
				const cartoes = await medir(page)
				expect(cartoes.length, `${lista.codigo} a ${largura}: cartões`).toBe(lista.linhas)
				cartoes.forEach((c, i) => {
					const onde = `${lista.codigo} a ${largura} · ${c.nome}`
					const titulo = c.partes.titulo
					const estado = c.partes.estado
					const contexto = c.partes.contexto
					const numero = c.partes.numero
					if (!titulo || !estado || !numero) {
						falhas.push(`${onde}: falta título, estado ou número`)
						return
					}
					// 1ª linha: o título, com o número à direita na mesma linha
					if (numero.y > fim(titulo) - 1 || numero.x < direita(titulo) - 1)
						falhas.push(`${onde}: o número não está à direita do título`)
					// 2ª linha: o estado, abaixo do título
					if (estado.y < fim(titulo) - 1) falhas.push(`${onde}: o estado não está abaixo do título`)
					// 3ª linha: o contexto, abaixo do estado
					if (contexto && contexto.y < fim(estado) - 1)
						falhas.push(`${onde}: o contexto não está abaixo do estado`)
					// a 2ª linha do nome abaixo do nome
					if (c.nomeDoTitulo && c.segundaLinha && c.segundaLinha.y < fim(c.nomeDoTitulo) - 1)
						falhas.push(`${onde}: a 2ª linha do nome não está abaixo do nome`)
					// cada parte dentro do cartão e nenhuma sobre a vizinha
					const partes = presentes(c)
					for (const [papel, caixa] of partes) {
						if (
							caixa.x < c.caixa.x - 0.5 ||
							direita(caixa) > direita(c.caixa) + 0.5 ||
							caixa.y < c.caixa.y - 0.5 ||
							fim(caixa) > fim(c.caixa) + 0.5
						)
							falhas.push(`${onde}: ${papel} passa da borda do cartão`)
					}
					partes.forEach(([a, caixaA], ia) => {
						for (const [b, caixaB] of partes.slice(ia + 1))
							if (cruza(caixaA, caixaB)) falhas.push(`${onde}: ${a} cobre ${b}`)
					})
					// o cartão de baixo começa depois da base deste
					const proximo = cartoes[i + 1]
					if (proximo && proximo.caixa.y < fim(c.caixa) - 0.5) falhas.push(`${onde}: cobre o cartão de baixo`)
				})
				// a lista que tem contexto o mostra em algum cartão: a ausência acima não é a falta de tudo
				expect(
					cartoes.filter(c => c.partes.contexto).length > 0,
					`${lista.codigo} a ${largura}: algum cartão com contexto`,
				).toBe(lista.temContexto)
			}
		}
		expect(falhas).toEqual([])
	})

	for (const lista of COM_ACAO) {
		test(`${lista.codigo}: a parte que a linha não tem some do cartão sem deixar buraco`, async ({
			browser,
		}) => {
			const falhas: string[] = []
			const page = await abrirLista(browser, lista, LARGURAS[0])
			for (const largura of LARGURAS) {
				await page.setViewportSize({ width: largura, height: 900 })
				const cartoes = await medir(page)

				// a ação: um cartão a tem e outro não (provado antes de medir a falta)
				const semAcao = cartoes.filter(c => c.botoesNaAcao === 0)
				expect(
					cartoes.some(c => c.botoesNaAcao > 0),
					`${lista.codigo} a ${largura}: algum cartão com ação`,
				).toBe(true)
				expect(semAcao.length, `${lista.codigo} a ${largura}: cartão sem ação na fixture`).toBeGreaterThan(0)
				for (const c of semAcao) {
					const onde = `${lista.codigo} a ${largura} · ${c.nome}`
					// a célula sem botão não leva faixa vazia (a borda de cima e o respiro dela) para dentro do cartão
					if (c.partes.acao)
						falhas.push(`${onde}: a célula de ação, sem botão nenhum, ocupa ${c.partes.acao.h} px do cartão`)
					const maisBaixa = Math.max(...presentes(c).map(([, caixa]) => fim(caixa)))
					const sobra = fim(c.caixa) - maisBaixa
					// só o respiro do cartão (padding + borda) depois da última parte: a ação ausente não deixa linha
					if (Math.abs(sobra - c.rodape) > 1.5)
						falhas.push(`${onde}: ${sobra} px entre a última parte e a base, esperado ${c.rodape}`)
				}

				// o título sem 2ª linha é só o nome: o `gap` do título não sobra
				const semSegunda = cartoes.filter(c => !c.segundaLinha)
				expect(
					cartoes.some(c => c.segundaLinha),
					`${lista.codigo} a ${largura}: algum nome com 2ª linha`,
				).toBe(true)
				for (const c of semSegunda) {
					const titulo = c.partes.titulo as Caixa
					const nome = c.nomeDoTitulo as Caixa
					if (titulo.h - nome.h > 1.5)
						falhas.push(
							`${lista.codigo} a ${largura} · ${c.nome}: o título tem ${titulo.h} px para um nome de ${nome.h}`,
						)
				}

				// o cartão de baixo e o de cima distam um `gap` do `tbody`, sem linha vazia no meio
				cartoes.slice(1).forEach((c, i) => {
					const anterior = cartoes[i] as Cartao
					const entre = c.caixa.y - fim(anterior.caixa)
					if (entre < 0 || entre > 16)
						falhas.push(`${lista.codigo} a ${largura} · ${c.nome}: ${entre} px entre os cartões`)
				})
			}
			expect(falhas).toEqual([])
		})
	}

	for (const largura of LARGURAS) {
		test(`o cartão não rola de lado a ${largura}`, async ({ browser }) => {
			const falhas: string[] = []
			for (const lista of LISTAS) {
				const page = await abrirLista(browser, lista, largura)
				const { rolagem, janela } = await paginaRola(page)
				if (rolagem > janela)
					falhas.push(`${lista.codigo}: a página tem ${rolagem} px numa janela de ${janela}`)
				const cartoes = await medir(page)
				expect(cartoes.length, `${lista.codigo}: cartões`).toBe(lista.linhas)
				for (const c of cartoes) {
					const onde = `${lista.codigo} · ${c.nome}`
					if (c.rolagem.cartao > c.rolagem.cartaoVisivel)
						falhas.push(
							`${onde}: o cartão tem ${c.rolagem.cartao} px de conteúdo para ${c.rolagem.cartaoVisivel}`,
						)
					if (c.rolagem.tabela > c.rolagem.tabelaVisivel)
						falhas.push(
							`${onde}: a tabela tem ${c.rolagem.tabela} px de conteúdo para ${c.rolagem.tabelaVisivel}`,
						)
					if (direita(c.caixa) > janela + 0.5)
						falhas.push(`${onde}: o cartão passa da janela (${direita(c.caixa)})`)
				}
			}
			expect(falhas).toEqual([])
		})
	}

	test('a ação do cartão tem 44 px de toque', async ({ browser }) => {
		const falhas: string[] = []
		for (const lista of COM_ACAO) {
			const page = await abrirLista(browser, lista, LARGURAS[0])
			for (const largura of LARGURAS) {
				await page.setViewportSize({ width: largura, height: 900 })
				const botoes = await page.evaluate(() =>
					[
						...document.querySelectorAll<HTMLElement>('tr.dwhub-tabela-linha > td[data-papel="acao"] button'),
					].map(el => {
						// fora da janela o `elementFromPoint` devolve nada: o botão vai ao meio dela antes
						el.scrollIntoView({ block: 'center' })
						const r = el.getBoundingClientRect()
						const topo = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
						return {
							nome: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '',
							gatilho: el.getAttribute('data-slot') === 'menu-da-linha',
							w: r.width,
							h: r.height,
							noCentro: topo ? (el.contains(topo) ? 'ele' : `outro: ${topo.tagName}`) : 'nada',
						}
					}),
				)
				// a prova só vale com o botão cheio e o ⋯ medidos
				expect(
					botoes.filter(b => !b.gatilho).length,
					`${lista.codigo} a ${largura}: botões cheios`,
				).toBeGreaterThan(0)
				expect(
					botoes.filter(b => b.gatilho).length,
					`${lista.codigo} a ${largura}: botões ⋯`,
				).toBeGreaterThan(0)
				for (const b of botoes) {
					const onde = `${lista.codigo} a ${largura} · ${b.nome}`
					if (b.h < 44) falhas.push(`${onde}: ${b.h} px de altura`)
					if (b.gatilho && b.w < 44) falhas.push(`${onde}: ${b.w} px de largura`)
					if (b.noCentro !== 'ele') falhas.push(`${onde}: o centro é de outro elemento (${b.noCentro})`)
				}
			}
		}
		expect(falhas).toEqual([])
	})

	/**
	 * 125-BC-fix7: o WhatsApp da 2ª linha do nome é um alvo de toque de 44 px de altura, sem mudar o desenho. O link tem a
	 * altura de uma linha de 14 px dentro de uma linha clicável (o cartão abre o cliente): um toque uns pixels fora do
	 * texto caía no cartão e abria o cliente em vez da conversa. Com `pointer: coarse` o `::before` transparente dele
	 * cresce até 44 px, e o cartão tem a mesma altura que com o mouse. A prova é de toque de verdade (`hasTouch`,
	 * `page.touchscreen.tap`): a altura é a que o `elementFromPoint` atribui ao link, e o toque 10 px abaixo da caixa do
	 * texto abre o WhatsApp, não o cliente. 125-BC-fix7b: a área nasce no topo do texto e cresce para baixo (não sobe
	 * sobre o nome), por isso o toque é abaixo e não acima.
	 */
	test('a 390 o WhatsApp do cartão tem área de toque de 44 px', async ({ browser }) => {
		const B04 = LISTAS.find(l => l.codigo === 'B04') as Lista
		const comMouse = await abrirLista(browser, B04, 390)
		const alturaComMouse = await comMouse.evaluate(
			() => document.querySelector('tr.dwhub-tabela-linha')?.getBoundingClientRect().height ?? 0,
		)

		const page = await abrirLista(browser, B04, 390, { hasTouch: true })
		expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'o aparelho é de toque').toBe(
			true,
		)
		const cartao = page.locator('tr.dwhub-tabela-linha').filter({ hasText: 'Thiago Souza' })
		const link = cartao.locator('[data-slot="segunda-linha"] a.dwhub-link-whatsapp')
		await expect(link).toBeVisible()
		await link.scrollIntoViewIfNeeded()

		const area = await link.evaluate(el => {
			const caixa = el.getClientRects()[0] as DOMRect
			const x = caixa.left + caixa.width / 2
			// a área é o que o `elementFromPoint` atribui ao link, de 1 em 1 px a partir de 40 px acima do texto: é o que
			// um toque ali acerta
			let topo = Number.NaN
			let base = Number.NaN
			for (let y = Math.floor(caixa.top) - 40; y <= Math.ceil(caixa.bottom) + 60; y++) {
				const quem = document.elementFromPoint(x, y)
				if (!quem || !el.contains(quem)) continue
				if (Number.isNaN(topo)) topo = y
				base = y
			}
			return {
				x,
				topoDoTexto: caixa.top,
				baseDoTexto: caixa.bottom,
				desenho: caixa.height,
				topo,
				base,
				altura: Number.parseFloat(getComputedStyle(el, '::before').height) || 0,
			}
		})
		expect(
			area.altura,
			`a área de toque do WhatsApp (a caixa do texto tem ${area.desenho} px)`,
		).toBeGreaterThanOrEqual(44)
		expect(
			area.base - area.topo + 1,
			`o que o toque acerta, de ${area.topo} a ${area.base} (o texto vai de ${area.topoDoTexto} a ${area.baseDoTexto})`,
		).toBeGreaterThanOrEqual(44)
		// ela cresce para baixo: não sobe sobre a linha do nome (BC-fix7b)
		expect(area.topo, 'a área não começa acima do texto').toBeGreaterThanOrEqual(Math.floor(area.topoDoTexto))

		// o toque 10 px abaixo da caixa do texto, dentro da área: abre o WhatsApp, não o cliente
		const toque = await observarOToque(page)
		await page.touchscreen.tap(area.x, area.baseDoTexto + 10)
		expect(await toque.resultado, 'o toque 10 px abaixo do texto "WhatsApp"').toBe('whatsapp')
		expect(new URL(page.url()).pathname).toBe('/dwhub/clientes')

		// o desenho não muda: o cartão tem a altura de antes (a do mesmo cartão com o mouse)
		const alturaComToque = await cartao.evaluate(el => el.getBoundingClientRect().height)
		expect(
			Math.abs(alturaComToque - alturaComMouse),
			`o cartão: ${alturaComToque} px (toque), ${alturaComMouse} px (mouse)`,
		).toBeLessThanOrEqual(1)
	})

	/**
	 * 125-BC-fix7b: a área de toque do WhatsApp não sobe sobre o nome. O `::before` da BC-fix7 era centrado no texto da
	 * 2ª linha e subia ~12 px: como o WhatsApp vem depois do nome no DOM, um toque na metade de baixo do nome (o link do
	 * cliente) abria a conversa. A prova é de toque (`hasTouch`): o `elementFromPoint` em três pontos da metade de baixo do
	 * nome (esquerda, meio e direita do texto, e a 1 px da borda de baixo) é o link do cliente, e o toque no meio dela abre
	 * o cliente.
	 */
	test('a 390 o toque no nome do cartão abre o cliente, não o WhatsApp', async ({ browser }) => {
		const B04 = LISTAS.find(l => l.codigo === 'B04') as Lista
		const D04 = LISTAS.find(l => l.codigo === 'D04') as Lista
		// com a unidade ("Reserva do Vale · T2 · 704 ·") o WhatsApp desce para a 2ª fileira da 2ª linha, longe do nome; sem
		// ela ele abre a 2ª linha, a um passo do nome, e é aí que a área centrada subia sobre ele
		const semUnidade = (lista: Lista, corpo: { clientes: object[] }, primeiro: object): Lista => ({
			...lista,
			corpo: { ...corpo, clientes: [primeiro, ...corpo.clientes.slice(1)] },
		})
		const casos = [
			{ lista: B04, rotulo: 'B04', nome: 'Thiago Souza' },
			{
				lista: semUnidade(
					B04,
					CARTEIRA_DO_CORRETOR,
					clienteDoCorretor('k1', 'Thiago Souza', { unidade: null }),
				),
				rotulo: 'B04 sem unidade',
				nome: 'Thiago Souza',
			},
			{ lista: D04, rotulo: 'D04', nome: 'Ana Paula Moreira' },
			{
				lista: semUnidade(
					D04,
					CARTEIRA_DO_GERENTE,
					clienteDoGerente('g1', 'Ana Paula Moreira', { unidade: null }),
				),
				rotulo: 'D04 sem unidade',
				nome: 'Ana Paula Moreira',
			},
		]
		const falhas: string[] = []
		for (const { lista, rotulo, nome } of casos) {
			const page = await abrirLista(browser, lista, 390, { hasTouch: true })
			const cartao = page.locator('tr.dwhub-tabela-linha').filter({ hasText: nome })
			const link = cartao.locator('td[data-papel="titulo"] a.dwhub-celula-link')
			const whatsapp = cartao.locator('[data-slot="segunda-linha"] a.dwhub-link-whatsapp')
			await expect(link, `${rotulo}: o nome é o link do cliente`).toBeVisible()
			await expect(whatsapp, `${rotulo}: o cartão tem o WhatsApp`).toBeVisible()
			await link.scrollIntoViewIfNeeded()

			const pontos = await link.evaluate(el => {
				const faixa = document.createRange()
				faixa.selectNodeContents(el)
				const texto = faixa.getBoundingClientRect()
				const caixa = el.getBoundingClientRect()
				const xs = [texto.left + 1, texto.left + texto.width / 2, texto.right - 1]
				// a metade de baixo da linha do nome: 3/4 da altura e 1 px acima da borda de baixo
				const ys = [caixa.top + caixa.height * 0.75, caixa.bottom - 1]
				return ys.flatMap(y =>
					xs.map(x => {
						const topo = document.elementFromPoint(x, y)
						const quem = !topo
							? 'nada'
							: el.contains(topo)
								? 'o nome'
								: `${topo.tagName.toLowerCase()}.${String(topo.className)}`
						return { x: Math.round(x), y: Math.round(y), quem }
					}),
				)
			})
			for (const p of pontos) {
				if (p.quem !== 'o nome') falhas.push(`${rotulo} (${p.x}, ${p.y}): o ponto é de ${p.quem}`)
			}

			const alvo = await link.evaluate(el => {
				const faixa = document.createRange()
				faixa.selectNodeContents(el)
				const texto = faixa.getBoundingClientRect()
				const caixa = el.getBoundingClientRect()
				return { x: texto.left + texto.width / 2, y: caixa.top + caixa.height * 0.75 }
			})
			const toque = await observarOToque(page)
			await page.touchscreen.tap(alvo.x, alvo.y)
			const abriu = await toque.resultado
			if (abriu !== 'cliente')
				falhas.push(`${rotulo}: o toque no meio da metade de baixo do nome abriu o ${abriu}`)
		}
		expect(falhas).toEqual([])
	})

	/**
	 * 125-BC-fix7b: a área do WhatsApp não cobre nenhum outro controle do cartão. A02, o lead da captura: o WhatsApp na 2ª
	 * linha, o Enviar e o ⋯ embaixo. O centro e a borda de cima de cada botão da ação não são o WhatsApp.
	 * 125-D: o cartão vai ao meio da janela antes da medida, e só o WhatsApp é acusado: com a linha de indicadores da D a
	 * lista desce, e no fim da rolagem o ⋯ ficava sob o botão flutuante ("Novo lead"), que não é o que esta prova mede.
	 */
	test('a 390 a área do WhatsApp não cobre a ação nem o ⋯ do cartão', async ({ browser }) => {
		const A02 = LISTAS.find(l => l.codigo === 'A02') as Lista
		const page = await abrirLista(browser, A02, 390, { hasTouch: true })
		const cartao = page.locator('tr.dwhub-tabela-linha').filter({ hasText: 'Carla da Captura' })
		await expect(cartao.locator('[data-slot="segunda-linha"] a.dwhub-link-whatsapp')).toBeVisible()
		await cartao.evaluate(el => el.scrollIntoView({ block: 'center' }))
		const botoes = await cartao.evaluate(el =>
			[...el.querySelectorAll<HTMLElement>(':scope > td[data-papel="acao"] button')].map(botao => {
				const r = botao.getBoundingClientRect()
				// o centro e a borda de cima (2 px para dentro; a 1/4 e a 3/4 da largura, onde o canto arredondado já passou), em
				// três pontos: a área cresce para baixo, e é a borda de cima do botão que ela alcançaria primeiro
				const pontos = [
					[r.x + r.width / 2, r.y + r.height / 2],
					[r.x + r.width / 4, r.y + 2],
					[r.x + r.width / 2, r.y + 2],
					[r.x + (r.width * 3) / 4, r.y + 2],
				]
				return {
					nome: botao.getAttribute('aria-label') ?? botao.textContent?.trim() ?? '',
					deOutro: pontos.flatMap(([x, y]) => {
						const topo = document.elementFromPoint(x as number, y as number)
						return !topo?.closest('a.dwhub-link-whatsapp')
							? []
							: [
									`(${Math.round(x as number)}, ${Math.round(y as number)}): ${topo ? `${topo.tagName.toLowerCase()}.${String(topo.className)}` : 'nada'}`,
								]
					}),
				}
			}),
		)
		// a prova só vale com o botão cheio e o ⋯ medidos
		expect(botoes.length, 'o Enviar e o ⋯').toBeGreaterThanOrEqual(2)
		expect(botoes.filter(b => b.deOutro.length > 0)).toEqual([])
	})

	/**
	 * 125-BC-fix5: o ⋯ vai à direita da célula de ação, com ou sem o botão cheio ao lado. A régua é a posição medida: o
	 * teste de unidade só conferia que o ⋯ é irmão do botão, e continuava verde sem a regra de CSS que o empurra.
	 */
	test('o ⋯ fica à direita no cartão', async ({ browser }) => {
		const falhas: string[] = []
		for (const lista of COM_ACAO) {
			const page = await abrirLista(browser, lista, LARGURAS[0])
			const gatilhos = await page.evaluate(() =>
				[
					...document.querySelectorAll<HTMLElement>(
						'tr.dwhub-tabela-linha > td[data-papel="acao"] [data-slot="menu-da-linha"]',
					),
				].map(gatilho => {
					const celula = gatilho.closest('td') as HTMLElement
					const direitaDaCelula = celula.getBoundingClientRect().right
					return {
						nome: gatilho.getAttribute('aria-label') ?? '',
						soOGatilho: celula.querySelectorAll('button').length === 1,
						direita: gatilho.getBoundingClientRect().right,
						esperada: direitaDaCelula - Number.parseFloat(getComputedStyle(celula).paddingRight),
					}
				}),
			)
			// a prova só vale com o ⋯ medido, nas linhas com botão cheio ao lado e (B02) na que só tem o ⋯
			expect(gatilhos.length, `${lista.codigo}: botões ⋯`).toBeGreaterThan(1)
			expect(
				gatilhos.some(g => !g.soOGatilho),
				`${lista.codigo}: ⋯ com o botão cheio ao lado`,
			).toBe(true)
			if (lista.codigo === 'B02')
				expect(
					gatilhos.some(g => g.soOGatilho),
					`${lista.codigo}: linha que só tem o ⋯`,
				).toBe(true)
			for (const g of gatilhos)
				if (Math.abs(g.direita - g.esperada) > 1)
					falhas.push(
						`${lista.codigo} · ${g.nome}${g.soOGatilho ? ' (só o ⋯)' : ''}: o ⋯ termina em ${g.direita}, esperado ${g.esperada}`,
					)
		}
		expect(falhas).toEqual([])
	})

	/**
	 * 125-BC-fix5: a parte de texto livre da 2ª linha (a unidade, "corresp. <nome>") quebra entre as palavras dentro
	 * da coluna; só o que é de tamanho fixo (CPF mascarado, WhatsApp, origem) fica numa linha. A unidade longa
	 * passava 100 px por cima da coluna vizinha a 901 px, e a tabela rolava de lado a 390 px.
	 */
	async function medirAParteLonga(page: Page) {
		return page.evaluate(nomeDaLinha => {
			const linha = [...document.querySelectorAll<HTMLElement>('tr.dwhub-tabela-linha')].find(l =>
				l.querySelector(':scope > td[data-papel="titulo"]')?.textContent?.trim().startsWith(nomeDaLinha),
			)
			if (!linha) return null
			const titulo = linha.querySelector(':scope > td[data-papel="titulo"]') as HTMLElement
			const estado = linha.querySelector(':scope > td[data-papel="estado"]') as HTMLElement
			const tabela = linha.closest('table') as HTMLElement
			const celula = titulo.getBoundingClientRect()
			const vizinha = estado.getBoundingClientRect()
			const partes = [
				...titulo.querySelectorAll<HTMLElement>('[data-slot="segunda-linha"] > [data-parte]'),
			].map(parte => {
				const caixas = [...parte.getClientRects()]
				// o "·" do fim e o último caractere antes dele, na mesma linha?
				const textos: Text[] = []
				const andador = document.createTreeWalker(parte, NodeFilter.SHOW_TEXT)
				for (let no = andador.nextNode(); no; no = andador.nextNode())
					if ((no as Text).data.length > 0) textos.push(no as Text)
				const ultimo = textos[textos.length - 1] as Text
				let pontoNoFim: { ponto: number; antes: number } | null = null
				if (ultimo.data.endsWith('·')) {
					// o meio da letra na vertical: o link do WhatsApp e o texto solto têm topos de caixa diferentes
					const meioDe = (no: Text, i: number) => {
						const faixa = document.createRange()
						faixa.setStart(no, i)
						faixa.setEnd(no, i + 1)
						const r = faixa.getBoundingClientRect()
						return r.top + r.height / 2
					}
					// o último caractere que não é espaço (o `\s` inclui o U+00A0), antes do "·" (que pode estar noutro nó)
					let antes: number | null = null
					for (let n = textos.length - 1; n >= 0 && antes === null; n--) {
						const no = textos[n] as Text
						const fimDoTexto = n === textos.length - 1 ? no.data.length - 1 : no.data.length
						for (let i = fimDoTexto - 1; i >= 0; i--)
							if (!/\s/.test(no.data[i] as string)) {
								antes = meioDe(no, i)
								break
							}
					}
					pontoNoFim = { ponto: meioDe(ultimo, ultimo.data.length - 1), antes: antes ?? Number.NaN }
				}
				return {
					marca: parte.getAttribute('data-parte'),
					texto: (parte.textContent ?? '').trim(),
					// as linhas que a parte ocupa: a mesma altura (y) é a mesma linha, ainda que o texto venha em dois nós
					linhas: new Set(caixas.map(c => Math.round(c.y))).size,
					caixas: caixas.map(c => [c.x, c.y, c.width, c.height]),
					direita: Math.max(...caixas.map(c => c.right)),
					pontoNoFim,
				}
			})
			return {
				celula: { x: celula.x, y: celula.y, w: celula.width, h: celula.height },
				vizinha: { x: vizinha.x, y: vizinha.y },
				direitaDoCartao: linha.getBoundingClientRect().right,
				partes,
				janela: document.documentElement.clientWidth,
				rolagem: {
					pagina: document.documentElement.scrollWidth,
					cartao: linha.scrollWidth,
					cartaoVisivel: linha.clientWidth,
					tabela: tabela.scrollWidth,
					tabelaVisivel: tabela.clientWidth,
				},
			}
		}, NOME_DA_UNIDADE_LONGA)
	}

	const COM_UNIDADE = LISTAS.filter(l => l.codigo === 'D04' || l.codigo === 'B04')

	async function provarAParteLonga(browser: Browser, largura: number, noCartao: boolean) {
		const falhas: string[] = []
		for (const lista of COM_UNIDADE) {
			const page = await abrirLista(browser, lista, largura)
			const medida = await medirAParteLonga(page)
			expect(medida, `${lista.codigo} a ${largura}: a linha da unidade longa`).not.toBeNull()
			if (!medida) continue
			const onde = `${lista.codigo} a ${largura}`
			// a unidade (e, na B04, o correspondente) são as partes livres; o CPF, o WhatsApp e a origem, inteiros
			const livres = medida.partes.filter(p => p.marca === 'livre')
			expect(livres.length, `${onde}: partes livres na 2ª linha`).toBeGreaterThan(
				lista.codigo === 'B04' ? 1 : 0,
			)
			// o limite da parte: a borda direita da célula do título e, a 901, a coluna ao lado (o estado)
			const limite = noCartao ? medida.celula.x + medida.celula.w : medida.vizinha.x
			for (const parte of medida.partes) {
				if (parte.direita > limite + 0.5)
					falhas.push(`${onde}: "${parte.texto}" termina em ${parte.direita}, o limite é ${limite}`)
				if (noCartao && parte.direita > medida.direitaDoCartao + 0.5)
					falhas.push(`${onde}: "${parte.texto}" passa do cartão (${medida.direitaDoCartao})`)
				// o "·" nunca abre uma linha: está na mesma linha que o caractere de antes
				if (parte.pontoNoFim && !(Math.abs(parte.pontoNoFim.ponto - parte.pontoNoFim.antes) < 6))
					falhas.push(`${onde}: o "·" de "${parte.texto}" abre uma linha ${JSON.stringify(parte.pontoNoFim)}`)
			}
			// o controle: o CPF mascarado continua numa linha só
			const cpf = medida.partes.find(p => p.texto.startsWith('CPF'))
			expect(cpf, `${onde}: a parte do CPF`).toBeDefined()
			if (cpf && cpf.linhas !== 1)
				falhas.push(`${onde}: o CPF ocupa ${cpf.linhas} linhas ${JSON.stringify(cpf.caixas)}`)
			// e a tabela ou o cartão não rola de lado
			if (noCartao) {
				if (medida.rolagem.pagina > medida.janela)
					falhas.push(`${onde}: a página tem ${medida.rolagem.pagina} px numa janela de ${medida.janela}`)
				if (medida.rolagem.cartao > medida.rolagem.cartaoVisivel)
					falhas.push(
						`${onde}: o cartão tem ${medida.rolagem.cartao} px para ${medida.rolagem.cartaoVisivel}`,
					)
				if (medida.rolagem.tabela > medida.rolagem.tabelaVisivel)
					falhas.push(
						`${onde}: a tabela tem ${medida.rolagem.tabela} px para ${medida.rolagem.tabelaVisivel}`,
					)
			}
		}
		expect(falhas).toEqual([])
	}

	test('a parte longa da 2ª linha fica dentro do cartão a 390', async ({ browser }) => {
		await provarAParteLonga(browser, 390, true)
	})

	test('a parte longa da 2ª linha fica dentro da coluna a 901', async ({ browser }) => {
		await provarAParteLonga(browser, 901, false)
	})

	test('o menu do ⋯ do cartão tem itens de 44 px e cabe na janela', async ({ browser }) => {
		for (const lista of COM_ACAO) {
			const page = await abrirLista(browser, lista, LARGURAS[0])
			for (const largura of LARGURAS) {
				await page.setViewportSize({ width: largura, height: 900 })
				const gatilho = page.locator('tr.dwhub-tabela-linha [data-slot="menu-da-linha"]').first()
				await gatilho.scrollIntoViewIfNeeded()
				await gatilho.click()
				await expect(gatilho).toHaveAttribute('aria-expanded', 'true')
				const itens = await page.evaluate(() =>
					[...document.querySelectorAll<HTMLElement>('[data-slot="menu-da-linha-item"]')].map(el => {
						const r = el.getBoundingClientRect()
						return { nome: el.textContent?.trim() ?? '', esquerda: r.left, direita: r.right, h: r.height }
					}),
				)
				const janela = (await paginaRola(page)).janela
				expect(itens.length, `${lista.codigo} a ${largura}: itens do menu`).toBeGreaterThan(0)
				for (const item of itens) {
					const onde = `${lista.codigo} a ${largura} · ${item.nome}`
					expect(item.h, `${onde}: altura`).toBeGreaterThanOrEqual(44)
					expect(item.esquerda, `${onde}: esquerda`).toBeGreaterThanOrEqual(0)
					expect(item.direita, `${onde}: direita`).toBeLessThanOrEqual(janela)
				}
				await page.keyboard.press('Escape')
				await expect(gatilho).toHaveAttribute('aria-expanded', 'false')
			}
		}
	})

	/** O pixel `(x, y)` de um print PNG, lido num canvas do próprio navegador. */
	async function pixels(page: Page, png: Buffer, colunas: number[]) {
		return page.evaluate(
			async ({ base64, colunas }) => {
				const img = new Image()
				img.src = `data:image/png;base64,${base64}`
				await img.decode()
				const tela = document.createElement('canvas')
				tela.width = img.width
				tela.height = img.height
				const ctx = tela.getContext('2d') as CanvasRenderingContext2D
				ctx.drawImage(img, 0, 0)
				return {
					altura: img.height,
					largura: img.width,
					colunas: colunas.map(x =>
						Array.from({ length: img.height }, (_, y) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)]),
					),
				}
			},
			{ base64: png.toString('base64'), colunas },
		)
	}

	for (const largura of LARGURAS) {
		test(`a faixa de urgência da A02 vai inteira na borda do cartão a ${largura}`, async ({ browser }) => {
			const a02 = LISTAS[0] as Lista
			const page = await abrirLista(browser, a02, largura)
			const urgente = page.locator('tr.dwhub-tabela-linha[data-urgente]')
			const comum = page.locator('tr.dwhub-tabela-linha:not([data-urgente])').first()
			// só um lead da fixture vence o prazo: a faixa é dele e de mais nenhum
			await expect(urgente).toHaveCount(1)
			// no alto da janela: o botão do Next em dev fica no canto de baixo e cobriria a faixa no print
			await urgente.evaluate(el => el.scrollIntoView({ block: 'start' }))
			const medida = await urgente.evaluate(el => {
				const sonda = document.createElement('i')
				sonda.style.color = 'var(--danger)'
				document.body.append(sonda)
				const cor = getComputedStyle(sonda).color
				sonda.remove()
				const estilo = getComputedStyle(el)
				return {
					perigo: cor.match(/\d+/g)?.slice(0, 3).map(Number) ?? [],
					raio: Number.parseFloat(estilo.borderTopLeftRadius),
					borda: Number.parseFloat(estilo.borderLeftWidth),
				}
			})
			expect(medida.perigo.length, 'a cor --danger resolvida').toBe(3)

			const perto = (px: number[]) => px.every((v, i) => Math.abs(v - (medida.perigo[i] as number)) <= 24)

			// a coluna central da faixa (a borda de 1 px e depois 3 px de sombra interna), de cima a baixo
			const colunaDaFaixa = Math.floor(medida.borda + 1.5)
			const imagem = await pixels(page, await urgente.screenshot({ animations: 'disabled' }), [
				colunaDaFaixa,
				colunaDaFaixa + 6,
			])
			const faixa = imagem.colunas[0] as number[][]
			const dentro = imagem.colunas[1] as number[][]
			const de = Math.ceil(medida.raio) + 2
			const ate = imagem.altura - Math.ceil(medida.raio) - 2
			expect(ate - de, 'o trecho reto da borda do cartão').toBeGreaterThan(20)
			const quebras = []
			for (let y = de; y < ate; y++) if (!perto(faixa[y] as number[])) quebras.push(y)
			expect(quebras, `linhas da borda sem a cor da faixa`).toEqual([])
			// 6 px para dentro já é o fundo do cartão: a faixa tem 3 px, não pinta o cartão todo
			expect(
				perto(dentro[Math.floor(imagem.altura / 2)] as number[]),
				'o fundo do cartão não é da faixa',
			).toBe(false)

			// o cartão sem urgência não leva a faixa
			await comum.evaluate(el => el.scrollIntoView({ block: 'start' }))
			const semFaixa = await pixels(page, await comum.screenshot({ animations: 'disabled' }), [colunaDaFaixa])
			const meio = Math.floor(semFaixa.altura / 2)
			expect(
				perto((semFaixa.colunas[0] as number[][])[meio] as number[]),
				'o cartão comum não tem a faixa',
			).toBe(false)
		})
	}

	test('a 768 px é cartão, não tabela (o corte é 900 px)', async ({ browser }) => {
		const a02 = LISTAS[0] as Lista
		const page = await abrirLista(browser, a02, 768)
		const aos768 = await medir(page)
		// cartão: as células empilham (o título acima do estado), a tabela as poria lado a lado
		for (const c of aos768) {
			const titulo = c.partes.titulo as Caixa
			const estado = c.partes.estado as Caixa
			expect(estado.y, `${c.nome}: o estado abaixo do título a 768`).toBeGreaterThanOrEqual(fim(titulo) - 1)
		}
		const cabecalho = await page.locator('table.dwhub-tabela thead').boundingBox()
		expect(cabecalho?.height ?? 0, 'o cabeçalho de colunas sai da vista a 768').toBeLessThanOrEqual(1)

		// e a 901 volta a ser tabela: título e estado lado a lado, o cabeçalho de colunas à vista
		await page.setViewportSize({ width: 901, height: 900 })
		const aos901 = await medir(page)
		for (const c of aos901) {
			const titulo = c.partes.titulo as Caixa
			const estado = c.partes.estado as Caixa
			expect(estado.x, `${c.nome}: o estado ao lado do título a 901`).toBeGreaterThanOrEqual(
				direita(titulo) - 1,
			)
			expect(estado.y, `${c.nome}: o estado na linha do título a 901`).toBeLessThan(fim(titulo))
		}
	})
})
