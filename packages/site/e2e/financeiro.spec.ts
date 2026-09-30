import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 69 · Etapas depois da conformidade. O financeiro entra no Hub pela fila dele (a raiz), e registra
 * a próxima etapa de cada venda; o Gerente registra pela A06; o corretor lê o painel na B08.
 *
 * `packages/api` não roda aqui: a API falsa guarda o registro de cada `POST
 * /negociacoes/:id/financeiro/<passo>` e o devolve na leitura seguinte, como os usecases do módulo e a
 * leitura `GET /financeiros` fariam. As regras do lado da API (ordem, alcance, negociação cancelada,
 * datas e valores) estão em `FinanceiroUsecases.test.ts` e `FilaDoFinanceiro.test.ts`.
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '00000000-0000-4000-8000-00000000000a'
const OUTRA = '00000000-0000-4000-8000-00000000000b'
const CLIENTE = '00000000-0000-4000-8000-00000000000c'
const FINANCEIRO = { id: 'fin-e2e', nome: 'Fernanda Souza', papel: 'FINANCEIRO' }
const GERENTE = { id: 'gerente-e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }
const CORRETOR = { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }
type Quem = typeof FINANCEIRO | typeof GERENTE | typeof CORRETOR

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const ORDEM = ['AGUARDANDO_PREFEITURA', 'PREFEITURA_PAGOU', 'NOTA_EMITIDA', 'PAGAMENTO_EFETUADO', 'ENCERRADO']
const PASSO_DA_ETAPA: Record<string, string> = {
	AGUARDANDO_PREFEITURA: 'prefeitura',
	PREFEITURA_PAGOU: 'nota',
	NOTA_EMITIDA: 'pagamento',
	PAGAMENTO_EFETUADO: 'encerramento',
}

interface Venda {
	negociacaoId: string
	cliente: string
	unidade: string
	etapa: string
	prefeituraPagouEm: string | null
	nota: { numero: string; emitidaEm: string; valor: string } | null
	pagamento: { pagoEm: string; valor: string; forma: string } | null
}

interface Estado {
	vendas: Venda[]
	posts: { caminho: string; corpo: unknown }[]
	leiturasDaFila: number
	/** O código com que o próximo `POST` recusa; `null` aceita. */
	recusarCom: string | null
	atrasoMs: number
	/** Sem o campo `financeiro` na B08: a API de antes da task 69. */
	apiAntiga: boolean
}

const financeiroDe = (v: Venda) => ({
	id: `f-${v.negociacaoId}`,
	negociacaoId: v.negociacaoId,
	processoId: 'p1',
	etapa: v.etapa,
	prefeituraPagouEm: v.prefeituraPagouEm,
	nota: v.nota,
	pagamento: v.pagamento,
	abertoEm: '2026-09-18T15:00:00.000Z',
	atualizadoEm: '2026-09-20T15:00:00.000Z',
	encerradoEm: v.etapa === 'ENCERRADO' ? '2026-09-29T15:00:00.000Z' : null,
})

function fila(e: Estado, etapa: string | null) {
	const contagem = Object.fromEntries([
		['EM_ABERTO', e.vendas.filter(v => v.etapa !== 'ENCERRADO').length],
		...ORDEM.map(o => [o, e.vendas.filter(v => v.etapa === o).length]),
	])
	return {
		contagem,
		itens: e.vendas
			.filter(v => (etapa ? v.etapa === etapa : v.etapa !== 'ENCERRADO'))
			.map(v => ({
				negociacao: {
					id: v.negociacaoId,
					clienteId: CLIENTE,
					cliente: v.cliente,
					unidade: v.unidade,
					corretor: 'Marcos Silva',
				},
				financeiro: financeiroDe(v),
			})),
	}
}

/** A negociação conforme, como a A06 (Gerente) e a B08 (corretor) a leem. */
function negociacao(e: Estado, quem: Quem) {
	const venda = e.vendas.find(v => v.negociacaoId === NEGOCIACAO) as Venda
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: CLIENTE,
			cliente: venda.cliente,
			unidade: venda.unidade,
			corretor: 'Marcos Silva',
			valor: '342000.00',
			situacao: 'ENTREGUE',
			iniciadaEm: '2026-08-18T12:00:00.000Z',
			atualizadoEm: '2026-09-20T12:00:00.000Z',
		},
		etapa: 'IMOVEL_ENTREGUE',
		...(quem.papel === 'CORRETOR'
			? { telefone: '83999994821', contagem: { documentos: 0, visitas: 0 } }
			: {}),
		jornada: [],
		unidade: {
			empreendimentoId: 'e1',
			empreendimento: 'Reserva do Vale',
			bloco: 'T2',
			numero: '704',
			andar: 7,
			quartos: 2,
			metragem: '58.00',
			desdeEm: '2026-08-18T12:00:00.000Z',
		},
		financiamento: null,
		pendencia: null,
		documentacaoQueFalta: [],
		anotacoes: [],
		acoes: quem.papel === 'GERENTE' && venda.etapa !== 'ENCERRADO' ? ['REGISTRAR_FINANCEIRO'] : [],
		...(e.apiAntiga ? {} : { financeiro: financeiroDe(venda) }),
	}
}

async function montarApi(page: Page, quem: Quem, inicial: Partial<Estado> = {}) {
	const estado: Estado = {
		vendas: [
			{
				negociacaoId: NEGOCIACAO,
				cliente: 'Ana Paula Santos',
				unidade: 'Reserva do Vale · T2 · 704',
				etapa: 'AGUARDANDO_PREFEITURA',
				prefeituraPagouEm: null,
				nota: null,
				pagamento: null,
			},
			{
				negociacaoId: OUTRA,
				cliente: 'Bruno Lima',
				unidade: 'Parque das Flores · A · 101',
				etapa: 'NOTA_EMITIDA',
				prefeituraPagouEm: '2026-09-20',
				nota: { numero: 'NFS-e 457', emitidaEm: '2026-09-22', valor: '4500.00' },
				pagamento: null,
			},
		],
		posts: [],
		leiturasDaFila: 0,
		recusarCom: null,
		atrasoMs: 0,
		apiAntiga: false,
		...inicial,
	}
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const url = new URL(req.url())
		const caminho = url.pathname

		if (caminho === '/equipe/me') return responder(route, 200, quem)
		if (caminho === '/financeiros') {
			estado.leiturasDaFila++
			return responder(route, 200, fila(estado, url.searchParams.get('etapa')))
		}
		if (
			caminho === `/hub/admin/negociacoes/${NEGOCIACAO}` ||
			caminho === `/hub/corretor/negociacoes/${NEGOCIACAO}`
		)
			return responder(route, 200, negociacao(estado, quem))
		const registro = /^\/negociacoes\/([^/]+)\/financeiro\/(\w+)$/.exec(caminho)
		if (registro && req.method() === 'POST') {
			const [, id, passo] = registro
			const corpo = req.postDataJSON() as Record<string, string>
			estado.posts.push({ caminho, corpo })
			if (estado.atrasoMs) await new Promise(r => setTimeout(r, estado.atrasoMs))
			const venda = estado.vendas.find(v => v.negociacaoId === id) as Venda
			if (estado.recusarCom) {
				// a outra pessoa registrou antes: a etapa andou
				if (estado.recusarCom === 'TRANSICAO_DE_FINANCEIRO_INVALIDA') {
					venda.etapa = ORDEM[ORDEM.indexOf(venda.etapa) + 1] as string
					venda.prefeituraPagouEm = '2026-09-21'
				}
				return responder(route, 409, { error: estado.recusarCom })
			}
			if (PASSO_DA_ETAPA[venda.etapa] !== passo)
				return responder(route, 409, { error: 'TRANSICAO_DE_FINANCEIRO_INVALIDA' })
			if (passo === 'prefeitura') venda.prefeituraPagouEm = corpo.pagoEm as string
			if (passo === 'nota')
				venda.nota = {
					numero: corpo.numero as string,
					emitidaEm: corpo.emitidaEm as string,
					valor: corpo.valor as string,
				}
			if (passo === 'pagamento')
				venda.pagamento = {
					pagoEm: corpo.pagoEm as string,
					valor: corpo.valor as string,
					forma: corpo.forma as string,
				}
			venda.etapa = ORDEM[ORDEM.indexOf(venda.etapa) + 1] as string
			return responder(route, 200, financeiroDe(venda))
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	return estado
}

async function entrar(page: Page, quem: Quem, inicial: Partial<Estado> = {}) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const api = await montarApi(page, quem, inicial)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	return api
}

const linha = (page: Page, cliente: string) => page.locator('tr', { hasText: cliente })
const dialogoDe = (page: Page, titulo: string) => page.getByRole('dialog', { name: titulo })

test.describe('Etapas depois da conformidade (task 69)', () => {
	test('o financeiro entra na fila, e registra o pagamento da prefeitura uma vez só', async ({ page }) => {
		const api = await entrar(page, FINANCEIRO, { atrasoMs: 800 })

		// a raiz do Hub dele é a fila, com a navbar só com "Financeiro" e sem a busca
		await expect(page.getByRole('heading', { name: 'Financeiro', level: 1 })).toBeVisible()
		const menu = page.getByRole('navigation', { name: 'Hub' })
		await expect(menu.getByRole('link', { name: 'Financeiro' })).toHaveAttribute('aria-current', 'page')
		await expect(menu.getByRole('link', { name: 'Clientes' })).toHaveCount(0)
		await expect(page.getByPlaceholder('Buscar por nome ou CPF')).toHaveCount(0)
		await expect(page.getByRole('tab', { name: /Em aberto/ })).toContainText('2')
		// o financeiro não abre a negociação: o nome não é link
		await expect(linha(page, 'Ana Paula Santos').getByRole('link')).toHaveCount(0)

		await linha(page, 'Ana Paula Santos')
			.getByRole('button', { name: 'Registrar pagamento da prefeitura' })
			.click()
		const dialogo = dialogoDe(page, 'Registrar pagamento da prefeitura')
		const data = dialogo.getByLabel('Data do pagamento da prefeitura')
		await data.fill('01012099')
		await dialogo.getByRole('button', { name: 'Registrar' }).click()
		await expect(dialogo).toContainText('A data não pode ser depois de hoje.')
		expect(api.posts).toHaveLength(0)

		await data.fill('20092026')
		await expect(data).toHaveValue('20/09/2026')
		// dois cliques colados: a trava do `useAcao` deixa sair um POST só
		await dialogo.getByRole('button', { name: 'Registrar' }).dblclick()
		await expect(dialogo.getByRole('button', { name: 'Registrar' })).toHaveAttribute('aria-busy', 'true')
		await expect(dialogo).toBeHidden()
		expect(api.posts).toEqual([
			{ caminho: `/negociacoes/${NEGOCIACAO}/financeiro/prefeitura`, corpo: { pagoEm: '2026-09-20' } },
		])
		await expect(
			page.getByRole('status').filter({ hasText: 'Pagamento da prefeitura registrado.' }),
		).toBeVisible()
		// a releitura do próprio registro também tira a etapa da tela, mas não é "outra pessoa"
		await expect(page.getByText('Outra pessoa registrou esta etapa.')).toHaveCount(0)
		// relida: a venda andou, e oferece o passo seguinte
		await expect(linha(page, 'Ana Paula Santos')).toContainText('Prefeitura pagou')
		await expect(
			linha(page, 'Ana Paula Santos').getByRole('button', { name: 'Registrar nota emitida' }),
		).toBeVisible()
	})

	test('a nota confere o valor antes da API, e manda número, data e valor', async ({ page }) => {
		const api = await entrar(page, FINANCEIRO, {
			vendas: [
				{
					negociacaoId: NEGOCIACAO,
					cliente: 'Ana Paula Santos',
					unidade: 'Reserva do Vale · T2 · 704',
					etapa: 'PREFEITURA_PAGOU',
					prefeituraPagouEm: '2026-09-20',
					nota: null,
					pagamento: null,
				},
			],
		})
		await linha(page, 'Ana Paula Santos').getByRole('button', { name: 'Registrar nota emitida' }).click()
		const dialogo = dialogoDe(page, 'Registrar nota emitida')
		await dialogo.getByLabel('Número da nota').fill('  NFS-e 900  ')
		await dialogo.getByLabel('Data de emissão').fill('22092026')
		await dialogo.getByRole('button', { name: 'Registrar' }).click()
		await expect(dialogo).toContainText('Use reais com até dois centavos')
		expect(api.posts).toHaveLength(0)

		await dialogo.getByLabel('Valor da nota').fill('4500,5')
		await expect(dialogo.getByLabel('Valor da nota')).toHaveValue('R$ 4.500,5')
		await dialogo.getByRole('button', { name: 'Registrar' }).click()
		await expect(dialogo).toBeHidden()
		expect(api.posts[0]?.corpo).toEqual({ numero: 'NFS-e 900', emitidaEm: '2026-09-22', valor: '4500.50' })
		await expect(linha(page, 'Ana Paula Santos')).toContainText('Nota R$ 4.500,50')
	})

	test('outra pessoa registrou antes: o diálogo fecha, a fila relê e diz por quê', async ({ page }) => {
		const api = await entrar(page, FINANCEIRO, { recusarCom: 'TRANSICAO_DE_FINANCEIRO_INVALIDA' })
		await linha(page, 'Ana Paula Santos')
			.getByRole('button', { name: 'Registrar pagamento da prefeitura' })
			.click()
		const dialogo = dialogoDe(page, 'Registrar pagamento da prefeitura')
		const antes = api.leiturasDaFila
		await dialogo.getByRole('button', { name: 'Registrar' }).click()

		await expect(dialogo).toBeHidden()
		await expect(page.getByRole('alert').filter({ hasText: 'mudou enquanto isso' })).toBeVisible()
		expect(api.leiturasDaFila).toBeGreaterThan(antes)
		// a tela relida não oferece mais o que a API recusou
		await expect(linha(page, 'Ana Paula Santos')).toContainText('Prefeitura pagou')
		await expect(
			linha(page, 'Ana Paula Santos').getByRole('button', { name: 'Registrar pagamento da prefeitura' }),
		).toHaveCount(0)
	})

	/** Review da #190: a releitura viva tirava a etapa da tela com o diálogo aberto, e ele sumia calado. */
	test('outra pessoa registrou com o diálogo aberto: a releitura fecha o diálogo e diz por quê', async ({
		page,
	}) => {
		await page.clock.install()
		const api = await entrar(page, FINANCEIRO)
		await linha(page, 'Ana Paula Santos')
			.getByRole('button', { name: 'Registrar pagamento da prefeitura' })
			.click()
		const dialogo = dialogoDe(page, 'Registrar pagamento da prefeitura')
		await expect(dialogo).toBeVisible()

		// o Gerente registrou em outra tela; a fila relê sozinha na volta seguinte
		const venda = api.vendas.find(v => v.negociacaoId === NEGOCIACAO) as Venda
		venda.etapa = 'PREFEITURA_PAGOU'
		venda.prefeituraPagouEm = '2026-09-21'
		const antes = api.leiturasDaFila
		await page.clock.runFor(31_000)

		await expect.poll(() => api.leiturasDaFila).toBeGreaterThan(antes)
		await expect(dialogo).toBeHidden()
		await expect(
			page.getByRole('alert').filter({ hasText: 'Outra pessoa registrou esta etapa.' }),
		).toBeVisible()
		await expect(linha(page, 'Ana Paula Santos')).toContainText('Prefeitura pagou')
		expect(api.posts).toHaveLength(0)
	})

	test('as abas vão à API, e os encerrados não oferecem nada', async ({ page }) => {
		await entrar(page, FINANCEIRO, {
			vendas: [
				{
					negociacaoId: NEGOCIACAO,
					cliente: 'Ana Paula Santos',
					unidade: 'Reserva do Vale · T2 · 704',
					etapa: 'ENCERRADO',
					prefeituraPagouEm: '2026-09-20',
					nota: { numero: 'NFS-e 457', emitidaEm: '2026-09-22', valor: '4500.00' },
					pagamento: { pagoEm: '2026-09-25', valor: '4500.00', forma: 'PIX' },
				},
			],
		})
		await expect(page.getByText('Nenhuma venda esperando o financeiro.')).toBeVisible()
		await page.getByRole('tab', { name: /Encerrado/ }).click()
		await expect(page).toHaveURL(/etapa=ENCERRADO/)
		await expect(linha(page, 'Ana Paula Santos')).toContainText('Pago R$ 4.500')
		await expect(linha(page, 'Ana Paula Santos').getByRole('button')).toHaveCount(0)
	})

	test('o Gerente registra pela A06, com a negociação já entregue', async ({ page }) => {
		const api = await entrar(page, GERENTE)
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
		const painel = page.getByRole('region', { name: 'Financeiro' })
		await expect(painel).toContainText('Aguardando a prefeitura')
		await painel.getByRole('button', { name: 'Registrar pagamento da prefeitura' }).click()
		const dialogo = dialogoDe(page, 'Registrar pagamento da prefeitura')
		await dialogo.getByLabel('Data do pagamento da prefeitura').fill('21092026')
		await dialogo.getByRole('button', { name: 'Registrar' }).click()
		await expect(dialogo).toBeHidden()
		expect(api.posts).toHaveLength(1)
		await expect(painel).toContainText('Prefeitura pagou')
		await expect(painel).toContainText('21/09/2026')
		await expect(painel.getByRole('button', { name: 'Registrar nota emitida' })).toBeVisible()
	})

	test('o corretor lê o painel na B08, sem registrar; com a API de antes, não há painel', async ({
		page,
	}) => {
		const api = await entrar(page, CORRETOR)
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
		const painel = page.getByRole('region', { name: 'Financeiro' })
		await expect(painel).toContainText('Aguardando a prefeitura')
		await expect(painel.getByRole('button')).toHaveCount(0)

		api.apiAntiga = true
		await page.reload()
		await expect(page.getByRole('region', { name: 'Etapa comercial' })).toBeVisible()
		await expect(page.getByRole('region', { name: 'Financeiro' })).toHaveCount(0)
	})
})
