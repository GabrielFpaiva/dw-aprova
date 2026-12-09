import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * N1 · Navegação sem recarregar a página (anexo B, item 1, da supertask de 29/09). A linha da
 * `Tabela` e os botões do Hub navegavam com `window.location`: cada clique carregava o documento de
 * novo, com a splash, o perfil relido e o cache das leituras apagado.
 *
 * O percurso é o do corretor na reunião: da carteira ao cliente, do cliente ao estoque, o interesse
 * registrado e a volta ao cliente, e dali a abrir a negociação, que nasce direto da B16 (106.4). O
 * documento carrega uma vez, no `goto` do login.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`) e tem estado, como em
 * `documentos-do-corretor.spec.ts`.
 */

/** A API falsa (`NEXT_PUBLIC_API_URL` do `playwright.config.ts`). Prender o host evita casar a própria página. */
const API = 'http://localhost:3101'
const CLIENTE = '11111111-1111-4111-8111-111111111111'
const EMPREENDIMENTO = '22222222-2222-4222-8222-222222222222'
/** Outro empreendimento da lista, que a API manda ANTES do `EMPREENDIMENTO` (o do interesse vem em segundo). */
const OUTRO_EMPREENDIMENTO = '55555555-5555-4555-8555-555555555555'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const CARTEIRA = {
	contagem: { TODOS: 1, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 0, SEM_NEGOCIACAO: 1 },
	clientes: [
		{
			id: CLIENTE,
			nome: 'Bruno Sales',
			cpf: '123.456.789-00',
			unidade: null,
			correspondente: null,
			atualizadoEm: '2026-09-28T12:00:00.000Z',
			etapa: 'SEM_NEGOCIACAO',
			telefone: null,
			negociacaoId: null,
		},
	],
}

/** O que a API da 106.4 manda em `interesseVivoUnico`: o interesse que o corretor acabou de registrar. */
type InteresseVivo = { id: string; empreendimentoId: string; preferenciaAndar: string | null }

function detalhe(comInteresse: boolean, interesseVivoUnico: InteresseVivo | null) {
	return {
		cliente: {
			id: CLIENTE,
			nome: 'Bruno Sales',
			cpf: '123.456.789-00',
			telefone: null,
			telefoneParaContato: null,
			desdeEm: '2026-08-01T12:00:00.000Z',
			etapa: comInteresse ? 'INTERESSE_RECEBIDO' : 'SEM_NEGOCIACAO',
		},
		contagem: { interesses: comInteresse ? 1 : 0, documentos: 0, visitas: 0, historico: 0 },
		jornada: [],
		responsaveis: [{ papel: 'CORRETOR', nome: 'Ana Lima' }],
		unidade: null,
		interesseVivoUnico,
		negociacaoId: null,
	}
}

/**
 * A API do corretor, com o interesse como estado. `atrasoDaReleitura` segura a leitura do cliente
 * depois do interesse: é a janela em que uma tela sem releitura mostraria o cliente de antes.
 * `comOutroInteresseVivo`: o cliente já tem outro interesse, então com o novo são vários e a API
 * manda `interesseVivoUnico: null` (106.4). `doisEmpreendimentos`: o estoque traz "Alameda Norte" antes de
 * "Reserva do Vale" (o do interesse), para a ordem da B10 depender do que a tela preparou.
 * `interesseSemAndar`: a API manda o único interesse vivo sem `preferenciaAndar`, e a B16 leva à B10 preparada.
 */
async function montarApi(
	page: Page,
	{
		atrasoDaReleituraMs = 0,
		comOutroInteresseVivo = false,
		doisEmpreendimentos = false,
		interesseSemAndar = false,
	} = {},
): Promise<unknown[]> {
	let comInteresse = false
	let vivo: InteresseVivo | null = null
	const pedidos: unknown[] = []
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Ana Lima', papel: 'CORRETOR' }),
	)
	// a raiz do Hub: vazia, só para o login terminar numa tela carregada
	await page.route(`${API}/hub/corretor/visao-geral`, route => route.fulfill({ status: 500, body: '' }))
	await page.route(new RegExp(`^${API}/hub/corretor/clientes(\\?.*)?$`), route => json(route, CARTEIRA))
	await page.route(new RegExp(`^${API}/hub/admin/clientes/${CLIENTE}$`), async route => {
		if (comInteresse && atrasoDaReleituraMs) await new Promise(r => setTimeout(r, atrasoDaReleituraMs))
		return json(route, detalhe(comInteresse, vivo))
	})
	await page.route(new RegExp(`^${API}/hub/admin/clientes/${CLIENTE}/interesses$`), route =>
		json(route, { interesses: [] }),
	)
	// task 93: a B10 lista os empreendimentos, com o valor do prédio
	await page.route(`${API}/hub/admin/imoveis`, route =>
		json(route, {
			empreendimentos: [
				...(doisEmpreendimentos
					? [{ id: OUTRO_EMPREENDIMENTO, nome: 'Alameda Norte', valor: '280000.00', capa: null }]
					: []),
				{ id: EMPREENDIMENTO, nome: 'Reserva do Vale', valor: '342000.00', capa: null },
			],
		}),
	)
	await page.route(`${API}/clientes/${CLIENTE}/interesses`, route => {
		if (route.request().method() !== 'POST') return route.fallback()
		const pedido = route.request().postDataJSON()
		pedidos.push(pedido)
		comInteresse = true
		vivo = comOutroInteresseVivo
			? null
			: {
					id: 'interesse-1',
					empreendimentoId: pedido.empreendimentoId,
					preferenciaAndar: interesseSemAndar ? null : pedido.preferenciaAndar,
				}
		return json(route, { id: 'interesse-1' }, 201)
	})
	return pedidos
}

/** Conta os `load` do documento: cada um é a página inteira carregando de novo. */
function contarCarregamentos(page: Page): { total: number } {
	const contagem = { total: 0 }
	page.on('load', () => {
		contagem.total++
	})
	return contagem
}

async function entrar(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test.describe('Hub · navegação sem recarregar a página', () => {
	test('um percurso de 5 cliques carrega o documento uma vez só', async ({ page }) => {
		const carregamentos = contarCarregamentos(page)
		await montarApi(page, { doisEmpreendimentos: true })
		const negociacaoAberta = 'negociacao-aberta-1'
		const diretas: unknown[] = []
		await page.route(`${API}/negociacoes/direta`, route => {
			if (route.request().method() !== 'POST') return route.fallback()
			diretas.push(route.request().postDataJSON())
			return json(route, { id: negociacaoAberta }, 201)
		})
		await entrar(page)

		// 1. a navbar leva à carteira
		await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
		await expect(page).toHaveURL(/\/dwhub\/clientes$/)

		// 2. a linha da Tabela, clicada fora do link do nome, abre o cliente
		await page.locator('.dwhub-tabela-linha', { hasText: 'Bruno Sales' }).getByText('123.456.789-00').click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(page.getByText('Sem negociação').first()).toBeVisible()

		// 3. "Registrar interesse" leva ao estoque em modo de escolha
		await page.getByRole('button', { name: 'Registrar interesse' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/imoveis\\?cliente=${CLIENTE}$`))

		// 4. escolher o andar e registrar o interesse escreve e volta ao cliente (task 93: sem unidade)
		const reserva = page.getByRole('article', { name: /Reserva do Vale/ })
		await reserva.getByLabel('Preferência de andar').selectOption('TERREO')
		await reserva.getByText('Registrar interesse').click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(page.getByText('Interesse recebido').first()).toBeVisible()

		// 5. com um interesse só e o andar dele (106.4, decisão do P.O. de 22/10), "Iniciar negociação" abre a
		// negociação ali mesmo, sem passar pelo estoque, com o empreendimento e o andar do interesse, e leva a
		// ela sem recarga
		await page.getByRole('button', { name: 'Iniciar negociação' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${negociacaoAberta}$`))
		// com o id do interesse, a API confere que ele ainda é o único vivo (review da #332)
		expect(diretas).toEqual([
			{
				clienteId: CLIENTE,
				empreendimentoId: EMPREENDIMENTO,
				preferenciaAndar: 'TERREO',
				interesseId: 'interesse-1',
			},
		])

		expect(carregamentos.total).toBe(1)
	})

	/** 106.4: com mais de um interesse vivo a API manda `null` e a B10 abre sem nada preparado, como antes. */
	test('com vários interesses vivos, "Iniciar negociação" abre a B10 sem nada preparado', async ({
		page,
	}) => {
		await montarApi(page, { comOutroInteresseVivo: true })
		await entrar(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)
		await page.getByRole('button', { name: 'Registrar interesse' }).click()
		await page.getByLabel('Preferência de andar').selectOption('TERREO')
		await page.getByRole('article').getByText('Registrar interesse').click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(page.getByText('Interesse recebido').first()).toBeVisible()

		await page.getByRole('button', { name: 'Iniciar negociação' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/imoveis\\?cliente=${CLIENTE}&abrir=1$`))
		await expect(page.getByLabel('Preferência de andar')).toHaveValue('')
	})

	/** 106.4: o único interesse vivo sem andar não abre direto; a B10 abre com o empreendimento dele primeiro. */
	test('com o único interesse vivo sem andar, "Iniciar negociação" leva à B10 com o empreendimento dele primeiro', async ({
		page,
	}) => {
		const carregamentos = contarCarregamentos(page)
		await montarApi(page, { doisEmpreendimentos: true, interesseSemAndar: true })
		const diretas: unknown[] = []
		await page.route(`${API}/negociacoes/direta`, route => {
			diretas.push(route.request().postDataJSON())
			return json(route, { id: 'nao-devia-abrir' }, 201)
		})
		await entrar(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)
		await page.getByRole('button', { name: 'Registrar interesse' }).click()
		await page
			.getByRole('article', { name: /Reserva do Vale/ })
			.getByLabel('Preferência de andar')
			.selectOption('TERREO')
		await page
			.getByRole('article', { name: /Reserva do Vale/ })
			.getByText('Registrar interesse')
			.click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(page.getByText('Interesse recebido').first()).toBeVisible()
		// sem o andar, o corretor ainda escolhe na B10: o card diz isso
		await expect(page.getByText('Escolha o imóvel e o andar com o cliente para começar.')).toBeVisible()
		const antes = carregamentos.total

		await page.getByRole('button', { name: 'Iniciar negociação' }).click()
		await expect(page).toHaveURL(
			new RegExp(`/dwhub/imoveis\\?cliente=${CLIENTE}&abrir=1&empreendimento=${EMPREENDIMENTO}$`),
		)
		// o estoque traz "Alameda Norte" primeiro: o cartão do interesse sobe ao topo (empreendimentoPrimeiro),
		// sem andar escolhido em cartão nenhum
		const cartoes = page.getByRole('article')
		await expect(cartoes).toHaveCount(2)
		await expect(cartoes.first()).toHaveAccessibleName(/Reserva do Vale/)
		await expect(cartoes.first().getByLabel('Preferência de andar')).toHaveValue('')
		await expect(cartoes.last().getByLabel('Preferência de andar')).toHaveValue('')
		expect(diretas).toEqual([])
		expect(carregamentos.total).toBe(antes)
	})

	/** 106.4, C-A12: id fora da lista lida ou andar inválido na URL são ignorados; a B10 abre como sempre. */
	// O guarda `lidos.some` de `preparoDaB10` não aparece na tela: a prova dele é o unitário "fora da lista" de `novaNegociacao.test.ts`.
	test('a B10 com id fora da lista mantém a ordem do estoque e não põe andar em cartão nenhum; andar que não existe é ignorado', async ({
		page,
	}) => {
		await montarApi(page, { doisEmpreendimentos: true })
		await entrar(page)
		const OUTRO = '33333333-3333-4333-8333-333333333333'
		const cartoes = page.getByRole('article')
		const andarDe = (cartao: ReturnType<typeof cartoes.first>) => cartao.getByLabel('Preferência de andar')

		// id forjado: a ordem do estoque não muda e nenhum cartão leva o andar da URL
		await page.goto(`/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${OUTRO}&andar=ULTIMO`)
		await expect(cartoes).toHaveCount(2)
		await expect(cartoes.first()).toHaveAccessibleName(/Alameda Norte/)
		await expect(andarDe(cartoes.first())).toHaveValue('')
		await expect(andarDe(cartoes.last())).toHaveValue('')

		// andar que não existe: o cartão do empreendimento sobe, mas sem andar escolhido
		await page.goto(
			`/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${EMPREENDIMENTO}&andar=COBERTURA`,
		)
		await expect(cartoes.first()).toHaveAccessibleName(/Reserva do Vale/)
		await expect(andarDe(cartoes.first())).toHaveValue('')
		await expect(andarDe(cartoes.last())).toHaveValue('')

		await page.goto(`/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${EMPREENDIMENTO}&andar=ULTIMO`)
		await expect(cartoes.first()).toHaveAccessibleName(/Reserva do Vale/)
		await expect(andarDe(cartoes.first())).toHaveValue('ULTIMO')
		await expect(andarDe(cartoes.last())).toHaveValue('')
	})

	/**
	 * Com a página recarregando, o cache morria e o cliente vinha da API. Sem recarga, o detalhe lido
	 * no passo 2 ainda está no cache: a tela relê antes de voltar, senão abriria com o cliente sem o
	 * interesse que acabou de ser registrado.
	 */
	/**
	 * 106.4, C-A13: o que a B10 leu do endereço segue o endereço. Trocar de cliente pela navegação, sem
	 * recarregar, não deixa o andar do anterior (nem o que veio do interesse dele) no cartão.
	 */
	test('trocar de cliente na B10, sem recarga, não deixa o empreendimento nem o andar do anterior', async ({
		page,
	}) => {
		const carregamentos = contarCarregamentos(page)
		await montarApi(page, { doisEmpreendimentos: true })
		await entrar(page)
		const cartoes = page.getByRole('article')
		const andarDe = (cartao: ReturnType<typeof cartoes.first>) => cartao.getByLabel('Preferência de andar')
		const navegarPara = (url: string) =>
			page.evaluate(
				u => (window as unknown as { next: { router: { push(u: string): void } } }).next.router.push(u),
				url,
			)

		await page.goto(`/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${EMPREENDIMENTO}&andar=ULTIMO`)
		await expect(cartoes.first()).toHaveAccessibleName(/Reserva do Vale/)
		await expect(andarDe(cartoes.first())).toHaveValue('ULTIMO')
		// o que a pessoa escolheu na tela também é do cliente de antes
		await andarDe(cartoes.first()).selectOption('TERREO')
		const antes = carregamentos.total

		// outro cliente: nada do que veio do endereço nem do que foi escolhido fica, e a ordem volta à do estoque
		const OUTRO = '44444444-4444-4444-8444-444444444444'
		await navegarPara(`/dwhub/imoveis?cliente=${OUTRO}&abrir=1`)
		await expect(page).toHaveURL(new RegExp(`cliente=${OUTRO}&abrir=1$`))
		await expect(cartoes.first()).toHaveAccessibleName(/Alameda Norte/)
		await expect(andarDe(cartoes.first())).toHaveValue('')
		await expect(andarDe(cartoes.last())).toHaveValue('')

		// o mesmo cliente, com outro empreendimento no endereço: o andar que a pessoa escolheu no cartão
		// anterior não vai junto, e o cartão novo abre com o andar do endereço
		await navegarPara(
			`/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${EMPREENDIMENTO}&andar=ULTIMO`,
		)
		await expect(andarDe(cartoes.first())).toHaveValue('ULTIMO')
		await andarDe(cartoes.first()).selectOption('TERREO')
		await navegarPara(
			`/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${OUTRO_EMPREENDIMENTO}&andar=ULTIMO`,
		)
		await expect(cartoes.first()).toHaveAccessibleName(/Alameda Norte/)
		await expect(andarDe(cartoes.first())).toHaveValue('ULTIMO')
		await expect(andarDe(cartoes.last())).toHaveValue('')
		expect(carregamentos.total).toBe(antes)
	})

	test('depois de registrar o interesse, o cliente abre já com ele, sem mostrar o de antes', async ({
		page,
	}) => {
		const pedidos = await montarApi(page, { atrasoDaReleituraMs: 1500 })
		await entrar(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)
		await expect(page.getByText('Sem negociação').first()).toBeVisible()
		await page.getByRole('button', { name: 'Registrar interesse' }).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/imoveis\\?cliente=${CLIENTE}$`))

		await page.getByLabel('Preferência de andar').selectOption('ULTIMO')
		await page.getByRole('article').getByText('Registrar interesse').click()

		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		// o pedido leva o empreendimento e o andar, sem unidade (task 93)
		expect(pedidos).toEqual([{ empreendimentoId: EMPREENDIMENTO, preferenciaAndar: 'ULTIMO' }])
		// no primeiro quadro do cliente, a etapa já é a nova: nada do "Sem negociação" lido antes
		await expect(page.getByText('Sem negociação')).toHaveCount(0, { timeout: 200 })
		await expect(page.getByText('Interesse recebido').first()).toBeVisible({ timeout: 200 })
	})

	test('o link do painel da B02 leva ao follow-up mensal sem recarregar', async ({ page }) => {
		const carregamentos = contarCarregamentos(page)
		await montarApi(page)
		await entrar(page)

		await page.route(new RegExp(`^${API}/hub/corretor/leads(\\?.*)?$`), route =>
			json(route, {
				contagem: {
					TODOS: 0,
					NOVO: 0,
					CONTATO_PENDENTE: 0,
					CONTATO_REALIZADO: 0,
					EM_AVALIACAO: 0,
					RECUPERADO: 0,
					SEM_POSSIBILIDADE: 0,
				},
				leads: [],
			}),
		)
		await page.getByRole('navigation').getByRole('link', { name: 'Leads' }).click()
		await expect(page).toHaveURL(/\/dwhub\/leads$/)
		// nenhum controle do Hub leva mais à G06 (task 101); o link "Follow-up mensal" do cabeçalho da página (era o do painel "Fila de leads", 125-D3) é um `Link`,
		// que navega pelo router: o documento não carrega de novo
		await page.getByRole('link', { name: 'Follow-up mensal' }).click()
		await expect(page).toHaveURL(/\/dwhub\/follow-ups$/)

		expect(carregamentos.total).toBe(1)
	})
	/**
	 * A G06 só se alcança pelo endereço (nenhum controle do Hub leva a ela desde a task 101). Aberta assim, o
	 * "Voltar" não tem passo anterior do Hub e vai ao início pelo router: o documento não carrega de novo.
	 */
	test('o Voltar da G06, aberta pelo endereço, vai ao início sem recarregar a página', async ({ page }) => {
		await montarApi(page)
		await entrar(page)
		await page.goto('/dwhub/em-construcao/registrar-contato-pela-navbar')
		await expect(page.getByRole('button', { name: 'Voltar' })).toBeVisible()

		const carregamentos = contarCarregamentos(page)
		await page.getByRole('button', { name: 'Voltar' }).click()
		await expect(page).toHaveURL(/\/dwhub$/)

		expect(carregamentos.total).toBe(0)
	})
	/**
	 * A sessão cai com a pessoa no Hub e a "sem permissão" manda para o login. Sem recarregar, o cache
	 * das leituras ia junto para a próxima pessoa que entrasse na mesma aba: o perfil de quem saiu
	 * (`/equipe/me`, relido só depois de 60 s) e as telas dela. O caminho até o login recarrega a página,
	 * como o "Sair" (`lib/auth/sair.ts`).
	 */
	test('a sessão que cai na "sem permissão" não deixa o cache para quem entra depois', async ({ page }) => {
		const carregamentos = contarCarregamentos(page)
		await montarApi(page)
		let quem: 'ana' | 'nenhum' | 'bruna' = 'ana'
		await page.route(`${API}/equipe/me`, route => {
			if (quem === 'nenhum') return route.fulfill({ status: 401, body: '' })
			return json(route, {
				id: quem,
				nome: quem === 'ana' ? 'Ana Lima' : 'Bruna Dias',
				papel: 'CORRETOR',
			})
		})
		await entrar(page)
		await expect(page.getByText('AL', { exact: true }).first()).toBeVisible()

		// a sessão cai; uma tela que o corretor não abre leva, pelo router, à "sem permissão"
		quem = 'nenhum'
		await page.evaluate(() =>
			(window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(
				'/dwhub/equipe',
			),
		)
		await expect(page).toHaveURL(/\/dwhub\/login$/)
		await expect.poll(() => carregamentos.total).toBe(2)

		quem = 'bruna'
		await page.getByLabel('E-mail').fill('bruna.dias@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()
		await expect(page).toHaveURL(/\/dwhub$/)
		await expect(page.getByText('BD', { exact: true }).first()).toBeVisible()
		await expect(page.getByText('AL', { exact: true })).toHaveCount(0)
	})
	/**
	 * O "Ver todos" do painel de conformidade da C02 era um link para `?aba=RETORNOS` na mesma rota. Sem
	 * recarregar, a tela não remonta e a aba, lida só na chegada, ficava onde estava.
	 */
	test('o "Ver todos" da conformidade na C02 abre a aba de conformidade', async ({ page }) => {
		const PROCESSO = '44444444-4444-4444-8444-444444444444'
		await montarApi(page)
		await page.route(`${API}/equipe/me`, route =>
			json(route, { id: 'e2e', nome: 'Carla Souza', papel: 'CORRESPONDENTE' }),
		)
		await page.route(`${API}/hub/correspondente/processos/${PROCESSO}`, route =>
			json(route, {
				processo: {
					id: PROCESSO,
					cliente: 'Bruno Sales',
					protocolo: null,
					etapa: 'EM_ANALISE',
					naEtapaDesdeEm: '2026-09-20T12:00:00.000Z',
					unidade: 'Reserva do Vale · T2 704',
					corretor: 'Ana Lima',
				},
				contagem: { documentos: 0, simulacoes: 0, retornos: 1 },
				etapas: [],
				complemento: {
					documentos: { quantidade: 0, ultimoAnexadoPor: null },
					simulacao: null,
					envio: { protocolo: null, enviadoEm: null },
					analise: { desdeEm: null, ultimoRetornoEm: null },
				},
				acoes: [],
				limiteDeArquivoMb: 10,
				simulacoes: [],
				retornos: [
					{
						id: 'r1',
						tipo: 'CONFORMIDADE',
						abrePendencia: false,
						descricao: 'Tudo conforme',
						recebidoEm: '2026-09-25T12:00:00.000Z',
						resolvidoEm: null,
					},
				],
				documentos: [],
			}),
		)
		await entrar(page)
		await page.goto(`/dwhub/financiamentos/${PROCESSO}`)
		const aba = (nome: RegExp) => page.getByRole('tab', { name: nome })
		await expect(aba(/^Etapas/)).toHaveAttribute('aria-selected', 'true')

		await page.getByText('Ver todos', { exact: true }).click()
		await expect(aba(/^Conformidade/)).toHaveAttribute('aria-selected', 'true')

		// e de novo, depois de a pessoa ter voltado a outra aba
		await aba(/^Etapas/).click()
		await page.getByText('Ver todos', { exact: true }).click()
		await expect(aba(/^Conformidade/)).toHaveAttribute('aria-selected', 'true')
	})
})
