import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B16.2 · O foco do diálogo de atribuir a pré-análise (task 106.5, E7b). O "Atribuir" que abre o diálogo mora no
 * painel "Pré-análise sem correspondente", que some quando a atribuição dá certo: o foco não pode ir ao body.
 * `ClienteConectada` passa `focoDeRetorno` com o seletor da aba selecionada; só um DOM real prova que ele acha o
 * elemento (os testes de unidade rodam sem DOM). Sem atribuir (o "Voltar"), o foco volta ao gatilho.
 */

const API = 'http://localhost:3101'
const CLIENTE = '00000000-0000-4000-8000-00000000000c'
const PRE_ANALISE = '00000000-0000-4000-8000-0000000000a1'
const CORRESPONDENTE = '00000000-0000-4000-8000-0000000000b1'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

type Correspondente = { id: string; nome: string; disponivel: boolean }
const RODRIGO: Correspondente = { id: CORRESPONDENTE, nome: 'Rodrigo Caldas', disponivel: true }
const PAULO: Correspondente = {
	id: '00000000-0000-4000-8000-0000000000b2',
	nome: 'Paulo Nunes',
	disponivel: false,
}

function leituraDaB16(atribuida: boolean, correspondentes: Correspondente[]) {
	return {
		cliente: {
			id: CLIENTE,
			nome: 'Ana Paula Santos',
			cpf: '123.456.789-09',
			telefone: '(83) 99999-4821',
			telefoneParaContato: '83999994821',
			desdeEm: '2026-08-12T12:00:00.000Z',
			etapa: 'INTERESSE_RECEBIDO',
		},
		contagem: { interesses: 1, documentos: 0, visitas: 0, historico: 4 },
		jornada: [],
		responsaveis: [{ papel: 'CORRETOR', nome: 'Marcos Silva' }],
		unidade: null,
		negociacaoId: null,
		negociacaoCancelada: null,
		negociacaoDeOutroCorretor: null,
		preAnaliseOrfa: atribuida ? null : { id: PRE_ANALISE, correspondentes },
	}
}

async function montar(
	page: Page,
	{
		correspondentes = [RODRIGO],
		releituraCai = false,
		relogioFalso = false,
		putRecusado = false,
		put5xx = false,
	}: {
		/** O PUT volta 500 `ERRO_INTERNO`: o diálogo fica aberto, com o erro do `useAcao`. */
		put5xx?: boolean
		correspondentes?: Correspondente[]
		releituraCai?: boolean
		relogioFalso?: boolean
		/** O PUT volta 409 `PRE_ANALISE_JA_ATRIBUIDA` sem gravar, e a releitura do detalhe cai até o teste a religar. */
		putRecusado?: boolean
	} = {},
) {
	let atribuida = false
	// a recusa do PUT derruba o detalhe até `religarODetalhe`; `sumida` tira a órfã do detalhe sem atribuir
	let detalheCai = false
	let sumida = false
	// o que a API devolve agora (o teste troca a lista com o diálogo aberto) e o que ela recebeu no PUT
	let lista = correspondentes
	const lidas = { detalhes: 0 }
	const puts: { correspondenteId?: string }[] = []
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'gerente-e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' })
		if (caminho === `/hub/admin/clientes/${CLIENTE}`) {
			// depois do PUT, a releitura do detalhe cai: a tela segue com a lista de antes
			if ((atribuida && releituraCai) || detalheCai) return responder(route, 500, { error: 'ERRO_INTERNO' })
			lidas.detalhes += 1
			return responder(route, 200, leituraDaB16(atribuida || sumida, lista))
		}
		if (caminho === `/pre-analises/${PRE_ANALISE}/correspondente` && req.method() === 'PUT') {
			puts.push(req.postDataJSON())
			if (put5xx) return responder(route, 500, { error: 'ERRO_INTERNO' })
			if (putRecusado) {
				detalheCai = true
				return responder(route, 409, { error: 'PRE_ANALISE_JA_ATRIBUIDA' })
			}
			atribuida = true
			return responder(route, 200, { id: PRE_ANALISE })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	// o intervalo da leitura viva nasce com a tela: o relógio tem de estar falso antes de ela abrir
	if (relogioFalso) await page.clock.install()
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('gabriel@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto(`/dwhub/clientes/${CLIENTE}`)
	return {
		puts,
		/** A API passa a devolver outra lista; a tela a lê na próxima releitura viva (`soltarARelei`). */
		trocarLista: (nova: Correspondente[]) => {
			lista = nova
		},
		/** O detalhe passa a vir sem a órfã (outra pessoa atribuiu) ou com ela de volta (voltou a ficar órfã). */
		sumirAOrfa: (sim: boolean) => {
			sumida = sim
		},
		/** A releitura do detalhe volta a responder, com o mesmo detalhe de antes. */
		religarODetalhe: () => {
			detalheCai = false
		},
		/** Adianta o relógio da página além do intervalo da leitura viva e espera a releitura chegar. */
		async soltarARelei() {
			const antes = lidas.detalhes
			await page.clock.fastForward(35_000)
			await expect.poll(() => lidas.detalhes).toBeGreaterThan(antes)
		},
	}
}

const atribuir = (page: Page) => page.getByRole('button', { name: 'Atribuir', exact: true })

test('atribuída, o painel some e o foco vai para a aba selecionada', async ({ page }) => {
	await montar(page)
	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo).toBeVisible()
	await dialogo.getByRole('button', { name: 'Atribuir' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(page.getByRole('heading', { name: 'Pré-análise sem correspondente' })).toHaveCount(0)
	const abaSelecionada = page.locator('.dwhub-abas-lista [role="tab"][aria-selected="true"]')
	await expect(abaSelecionada).toHaveCount(1)
	await expect(abaSelecionada).toBeFocused()
})

test('fechando pelo "Voltar", o foco volta ao "Atribuir" que abriu o diálogo', async ({ page }) => {
	await montar(page)
	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo).toBeVisible()
	await dialogo.getByRole('button', { name: 'Voltar' }).click()

	await expect(dialogo).toHaveCount(0)
	await expect(atribuir(page)).toBeFocused()
})

test('gravada com a releitura caída: o aviso aparece e o "Atribuir" do painel fica desligado, com o texto de atualizar', async ({
	page,
}) => {
	await montar(page, { releituraCai: true })
	await atribuir(page).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Atribuir' }).click()

	await expect(page.getByText('Pré-análise atribuída a Rodrigo Caldas.')).toBeVisible()
	await expect(atribuir(page)).toBeDisabled()
	await expect(page.getByText('Atualize a página para ver a situação de agora.')).toBeVisible()
})

test('com o primeiro indisponível, o marcado de saída é o disponível; escolhendo o indisponível, o diálogo leva o selo', async ({
	page,
}) => {
	await montar(page, { correspondentes: [PAULO, RODRIGO] })
	await expect(page.getByRole('radio', { name: /Rodrigo Caldas/ })).toBeChecked()
	await expect(page.getByRole('radio', { name: /Paulo Nunes/ })).not.toBeChecked()

	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo.getByText('Indisponível')).toHaveCount(0)
	await dialogo.getByRole('button', { name: 'Voltar' }).click()
	await expect(dialogo).toHaveCount(0)

	// a marca do rádio é um `span` que cobre o `input`: o clique vai no rótulo, como o da pessoa
	await page.locator('[data-slot="opcao"]', { hasText: 'Paulo Nunes' }).click()
	await expect(page.getByRole('radio', { name: /Paulo Nunes/ })).toBeChecked()
	await atribuir(page).click()
	await expect(dialogo).toBeVisible()
	await expect(dialogo.getByText('Indisponível')).toBeVisible()
})

const ANA: Correspondente = {
	id: '00000000-0000-4000-8000-0000000000b3',
	nome: 'Ana Alves',
	disponivel: true,
}

test('com o diálogo aberto, a releitura que tira o escolhido não troca o nome nem o id do PUT', async ({
	page,
}) => {
	const tela = await montar(page, { correspondentes: [RODRIGO, PAULO], relogioFalso: true })
	await page.locator('[data-slot="opcao"]', { hasText: 'Paulo Nunes' }).click()
	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo.getByText('Atribuir a pré-análise a Paulo Nunes')).toBeVisible()

	// Paulo sai da lista (desativado) enquanto o diálogo está aberto
	tela.trocarLista([RODRIGO])
	await tela.soltarARelei()
	await expect(page.locator('[data-slot="opcao"]', { hasText: 'Paulo Nunes' })).toHaveCount(0)
	await expect(dialogo.getByText('Atribuir a pré-análise a Paulo Nunes')).toBeVisible()

	await dialogo.getByRole('button', { name: 'Atribuir' }).click()
	await expect.poll(() => tela.puts.length).toBe(1)
	expect(tela.puts[0]?.correspondenteId).toBe(PAULO.id)
})

test('com o diálogo aberto, um disponível que entra antes por nome não vira o destinatário', async ({
	page,
}) => {
	const tela = await montar(page, { correspondentes: [RODRIGO], relogioFalso: true })
	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo.getByText('Atribuir a pré-análise a Rodrigo Caldas')).toBeVisible()

	tela.trocarLista([ANA, RODRIGO])
	await tela.soltarARelei()
	await expect(page.locator('[data-slot="opcao"]', { hasText: 'Ana Alves' })).toHaveCount(1)
	await expect(dialogo.getByText('Atribuir a pré-análise a Rodrigo Caldas')).toBeVisible()

	await dialogo.getByRole('button', { name: 'Atribuir' }).click()
	await expect.poll(() => tela.puts.length).toBe(1)
	expect(tela.puts[0]?.correspondenteId).toBe(RODRIGO.id)
})

for (const [largura, altura] of [
	[1440, 900],
	[1366, 657],
	[1280, 600],
	[1093, 525],
] as const) {
	test(`a ${largura}x${altura} o "Atribuir" do diálogo está à vista e recebe o clique`, async ({ page }) => {
		await page.setViewportSize({ width: largura, height: altura })
		await montar(page)
		await atribuir(page).click()
		const dialogo = page.getByRole('dialog')
		await expect(dialogo).toBeVisible()
		const primario = dialogo.getByRole('button', { name: 'Atribuir' })
		const medida = await primario.evaluate(botao => {
			const caixa = botao.getBoundingClientRect()
			const alvo = document.elementFromPoint(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2)
			return { baixo: caixa.bottom, janela: innerHeight, acerta: alvo !== null && botao.contains(alvo) }
		})
		expect(medida.baixo).toBeLessThanOrEqual(medida.janela)
		expect(medida.acerta).toBe(true)
	})
}

test('com a atribuição que sumiu da leitura, o diálogo não reabre sozinho quando a órfã volta (o destinatário é velho)', async ({
	page,
}) => {
	const tela = await montar(page, { correspondentes: [RODRIGO, PAULO], relogioFalso: true })
	await page.locator('[data-slot="opcao"]', { hasText: 'Paulo Nunes' }).click()
	await atribuir(page).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo.getByText('Atribuir a pré-análise a Paulo Nunes')).toBeVisible()

	// outra pessoa atribui: a leitura viva traz a pré-análise sem órfã, e o painel e o diálogo saem
	tela.sumirAOrfa(true)
	await tela.soltarARelei()
	await expect(page.getByRole('heading', { name: 'Pré-análise sem correspondente' })).toHaveCount(0)
	await expect(dialogo).toHaveCount(0)

	// o correspondente é desativado e a pré-análise volta a ser órfã: o painel volta, o diálogo não
	tela.sumirAOrfa(false)
	await tela.soltarARelei()
	await expect(page.getByRole('heading', { name: 'Pré-análise sem correspondente' })).toBeVisible()
	await expect(dialogo).toHaveCount(0)
	expect(tela.puts).toHaveLength(0)
})

test('recusada com a releitura caída, o "Atribuir" volta quando uma leitura viva chega com o mesmo detalhe', async ({
	page,
}) => {
	const tela = await montar(page, { putRecusado: true, relogioFalso: true })
	await atribuir(page).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Atribuir' }).click()
	await expect(page.getByText('Atualize a página para ver a situação de agora.')).toBeVisible()
	await expect(atribuir(page)).toBeDisabled()

	// a rede volta, e a leitura viva traz o detalhe de antes (mesmo conteúdo)
	tela.religarODetalhe()
	await tela.soltarARelei()
	await expect(atribuir(page)).toBeEnabled()
	await expect(page.getByText('Atualize a página para ver a situação de agora.')).toHaveCount(0)
})

for (const [largura, altura] of [
	[1440, 900],
	[1366, 657],
	[1280, 600],
	[1093, 525],
] as const) {
	test(`a ${largura}x${altura}, com o erro do 5xx e o selo "Indisponível", o "Atribuir" do diálogo está à vista e recebe o clique`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: largura, height: altura })
		await montar(page, { correspondentes: [PAULO], put5xx: true })
		await atribuir(page).click()
		const dialogo = page.getByRole('dialog')
		await expect(dialogo.getByText('Indisponível')).toBeVisible()
		const primario = dialogo.getByRole('button', { name: 'Atribuir' })
		await primario.click()
		await expect(dialogo.getByText('Não foi possível atribuir a pré-análise. Tente de novo.')).toBeVisible()
		await expect(dialogo.getByText('Indisponível')).toBeVisible()
		const medida = await primario.evaluate(botao => {
			const caixa = botao.getBoundingClientRect()
			const alvo = document.elementFromPoint(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2)
			return { baixo: caixa.bottom, janela: innerHeight, acerta: alvo !== null && botao.contains(alvo) }
		})
		expect(medida.baixo).toBeLessThanOrEqual(medida.janela)
		expect(medida.acerta).toBe(true)
	})
}
