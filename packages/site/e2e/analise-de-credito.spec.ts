import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 65 · Análise de crédito como etapa do processo (decisão 7 da supertask de 29/09). Na C02, com
 * os documentos recebidos, o correspondente registra o resultado; aprovado segue para a simulação, e
 * recusado ou condicionado encerra o processo.
 *
 * `packages/api` não roda aqui: a API falsa guarda o que o `POST /processos-caixa/:id/analise-de-credito`
 * recebeu e o devolve na leitura seguinte, como `RegistrarAnaliseDeCredito` e a leitura da C02 fariam.
 * As regras do lado da API (papéis, alcance, condição, auditoria, aviso) estão nos testes dela.
 */

const API = 'http://localhost:3101'
const PROCESSO = '00000000-0000-4000-8000-00000000c065'
const NEGOCIACAO = '00000000-0000-4000-8000-00000000065a'
const CLIENTE = '00000000-0000-4000-8000-00000000065c'
const CORRESPONDENTE = { id: 'corresp-e2e', nome: 'Bruno Sales', papel: 'CORRESPONDENTE' }
const GERENTE = { id: 'gerente-e2e', nome: 'Gabriel Paiva', papel: 'GERENTE' }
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
	credito: { resultado: string; condicao: string | null; em: string; por: string } | null
	posts: unknown[]
	/** A API de antes da task: sem a ação e sem o `credito` no complemento. */
	apiAntiga: boolean
	/** A próxima escrita responde este erro (outra aba já registrou). */
	recusarCom: string | null
}

const ORDEM = [
	'DOCUMENTOS_RECEBIDOS',
	'ANALISE_CREDITO',
	'SIMULACAO',
	'AGUARDANDO_ASSINATURA',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'CONFORME',
]

/** O que `GET /hub/correspondente/processos/:id` devolve, na etapa que o crédito decidiu. */
function leituraDaC02(e: Estado) {
	const aprovado = e.credito?.resultado.startsWith('APROVADO')
	const etapa = !e.credito ? 'DOCUMENTOS_RECEBIDOS' : aprovado ? 'ANALISE_CREDITO' : 'CREDITO_NAO_APROVADO'
	const ordem = e.apiAntiga ? ORDEM.filter(o => o !== 'ANALISE_CREDITO') : ORDEM
	const atual = e.credito ? 1 : 0
	return {
		processo: {
			id: PROCESSO,
			cliente: 'Ana Paula Santos',
			protocolo: null,
			etapa,
			naEtapaDesdeEm: '2026-09-28T15:00:00.000Z',
			unidade: 'Reserva do Vale · T2 · 704',
			corretor: 'Marcos Silva',
		},
		contagem: { documentos: 7, simulacoes: 0, retornos: 0 },
		etapas: ordem.map((nome, i) => ({
			etapa: nome,
			estado: i < atual ? 'feito' : i === atual ? 'atual' : 'futuro',
			em: i === 0 ? '2026-09-26T15:00:00.000Z' : i === 1 && e.credito ? e.credito.em : null,
		})),
		complemento: {
			documentos: { quantidade: 7, ultimoAnexadoPor: 'Marcos Silva' },
			simulacao: null,
			envio: { protocolo: null, enviadoEm: null },
			analise: { desdeEm: null, ultimoRetornoEm: null },
			...(e.apiAntiga ? {} : { credito: e.credito }),
		},
		acoes: e.apiAntiga
			? ['CADASTRAR_SIMULACAO']
			: !e.credito
				? ['REGISTRAR_ANALISE_DE_CREDITO']
				: aprovado
					? ['CADASTRAR_SIMULACAO']
					: [],
		limiteDeArquivoMb: 10,
		simulacoes: [],
		retornos: [],
		documentos: [],
		negociacaoId: NEGOCIACAO,
		podeAnotar: true,
		anotacoes: [],
	}
}

/** `GET /hub/admin/clientes/:id` na visão do Gerente (D05), com a negociação dele. */
function leituraDaD05() {
	return {
		cliente: {
			id: CLIENTE,
			nome: 'Ana Paula Santos',
			cpf: '123.456.789-09',
			telefone: '(83) 99999-4821',
			telefoneParaContato: '83999994821',
			desdeEm: '2026-08-12T12:00:00.000Z',
			etapa: 'FINANCIAMENTO',
		},
		contagem: { interesses: 1, documentos: 7, visitas: 1, historico: 12 },
		jornada: [],
		responsaveis: [
			{ papel: 'CORRETOR', nome: 'Marcos Silva' },
			{ papel: 'CORRESPONDENTE', nome: 'Bruno Sales' },
		],
		unidade: {
			empreendimentoId: 'e1',
			empreendimento: 'Reserva do Vale',
			bloco: 'T2',
			numero: '704',
			andar: 7,
			quartos: 2,
			metragem: '58.00',
			valor: '342000.00',
			estado: 'EM_NEGOCIACAO',
		},
		negociacaoId: NEGOCIACAO,
	}
}

/** `GET /hub/admin/negociacoes/:id` (A06): a B08 sem o telefone, com a ação do Gerente. */
function leituraDaA06(e: Estado) {
	const aprovado = e.credito?.resultado.startsWith('APROVADO')
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: CLIENTE,
			cliente: 'Ana Paula Santos',
			unidade: 'Reserva do Vale · T2 · 704',
			corretor: 'Marcos Silva',
			valor: '342000.00',
			atualizadoEm: '2026-09-28T12:00:00.000Z',
			situacao: !e.credito ? 'DOCUMENTOS' : aprovado ? 'FINANCIAMENTO' : 'CREDITO_NAO_APROVADO',
			iniciadaEm: '2026-08-18T12:00:00.000Z',
		},
		etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		jornada: [],
		unidade: { empreendimento: 'Reserva do Vale', bloco: 'T2', numero: '704' },
		financiamento: {
			processoId: PROCESSO,
			correspondente: 'Bruno Sales',
			etapa: !e.credito ? 'DOCUMENTOS_RECEBIDOS' : aprovado ? 'ANALISE_CREDITO' : 'CREDITO_NAO_APROVADO',
			parcelaEstimada: null,
			entrada: null,
			atualizadoEm: '2026-09-28T12:00:00.000Z',
			simulacao: null,
			inconformidade: null,
			credito: e.credito,
		},
		pendencia: null,
		documentacaoQueFalta: [],
		anotacoes: [],
		acoes: e.credito ? [] : ['REGISTRAR_ANALISE_DE_CREDITO'],
	}
}

async function entrar(page: Page, inicial: Partial<Estado> = {}, quem = CORRESPONDENTE) {
	const estado: Estado = { credito: null, posts: [], apiAntiga: false, recusarCom: null, ...inicial }
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') return responder(route, 200, quem)
		if (caminho === `/hub/admin/clientes/${CLIENTE}`) return responder(route, 200, leituraDaD05())
		if (caminho === `/hub/admin/negociacoes/${NEGOCIACAO}`) return responder(route, 200, leituraDaA06(estado))
		if (caminho === `/hub/correspondente/processos/${PROCESSO}`)
			return responder(route, 200, leituraDaC02(estado))
		if (caminho === `/processos-caixa/${PROCESSO}/analise-de-credito` && req.method() === 'POST') {
			const corpo = req.postDataJSON() as { resultado: string; condicao?: string }
			estado.posts.push(corpo)
			if (estado.recusarCom) {
				// outra aba registrou antes: a leitura seguinte já traz o resultado dela
				estado.credito = {
					resultado: 'APROVADO_30',
					condicao: null,
					em: '2026-09-28T13:00:00.000Z',
					por: 'Gerente',
				}
				return responder(route, 422, { error: estado.recusarCom })
			}
			estado.credito = {
				resultado: corpo.resultado,
				condicao: corpo.condicao ?? null,
				em: '2026-09-28T12:00:00.000Z',
				por: quem.nome,
			}
			const etapa = corpo.resultado.startsWith('APROVADO') ? 'ANALISE_CREDITO' : 'CREDITO_NAO_APROVADO'
			return responder(route, 200, { etapa })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: COMPILACAO })
	if (quem === CORRESPONDENTE) await page.goto(`/dwhub/financiamentos/${PROCESSO}`)
	return estado
}

const dialogo = (page: Page) => page.getByRole('dialog', { name: 'Registrar análise de crédito' })
const linhas = (page: Page) => page.locator('.dwhub-linha-tempo > li')

test.describe('Análise de crédito como etapa do processo (task 65)', () => {
	test('C02: condicionado encerra o processo, com a condição na linha do tempo', async ({ page }) => {
		const api = await entrar(page)
		await expect(linhas(page).nth(1)).toContainText('Análise de crédito')

		await page.getByRole('button', { name: 'Registrar análise de crédito' }).click()
		await expect(dialogo(page)).toContainText('Ana Paula Santos · Reserva do Vale · T2 · 704')
		const registrar = dialogo(page).getByRole('button', { name: 'Registrar análise' })
		await expect(registrar).toBeDisabled()
		await dialogo(page).getByLabel('Resultado').selectOption('CONDICIONADO')
		await expect(registrar).toBeDisabled()
		await dialogo(page).getByLabel('Condição').fill('  Entrada mínima de R$ 20 mil  ')
		await registrar.click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toEqual([{ resultado: 'CONDICIONADO', condicao: 'Entrada mínima de R$ 20 mil' }])
		await expect(page.getByText('Análise registrada. O processo foi encerrado')).toBeVisible()
		await expect(page.getByText(/^Crédito não aprovado/).first()).toBeVisible()
		await expect(linhas(page).nth(1)).toContainText(
			'Condicionado · Entrada mínima de R$ 20 mil · Bruno Sales',
		)
		await expect(page.getByRole('button', { name: 'Registrar análise de crédito' })).toHaveCount(0)
	})

	test('C02: aprovado segue para a simulação, que passa a ser oferecida', async ({ page }) => {
		const api = await entrar(page)
		await page.getByRole('button', { name: 'Registrar análise de crédito' }).click()
		await dialogo(page).getByLabel('Resultado').selectOption('APROVADO_25')
		await expect(dialogo(page)).not.toContainText('Condição')
		await dialogo(page).getByRole('button', { name: 'Registrar análise' }).click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toEqual([{ resultado: 'APROVADO_25' }])
		await expect(page.getByText('Crédito aprovado. O processo segue para a simulação.')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Cadastrar nova simulação' })).toBeVisible()
	})

	test('C02: outra pessoa registrou antes; o diálogo fecha e o erro fica sobre a tela relida', async ({
		page,
	}) => {
		const api = await entrar(page, { recusarCom: 'TRANSICAO_DE_PROCESSO_INVALIDA' })
		await page.getByRole('button', { name: 'Registrar análise de crédito' }).click()
		await dialogo(page).getByLabel('Resultado').selectOption('RECUSADO')
		await dialogo(page).getByRole('button', { name: 'Registrar análise' }).click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toHaveLength(1)
		await expect(page.getByText('A análise de crédito deste processo já foi registrada')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Cadastrar nova simulação' })).toBeVisible()
	})

	test('D05: o Gerente registra na aba Financiamento do cliente, e o resultado fica no painel', async ({
		page,
	}) => {
		const api = await entrar(page, {}, GERENTE)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)
		await page.getByRole('tab', { name: /Financiamento/ }).click({ timeout: COMPILACAO })

		await page.getByRole('button', { name: 'Registrar análise de crédito' }).click()
		await dialogo(page).getByLabel('Resultado').selectOption('APROVADO_30')
		await dialogo(page).getByRole('button', { name: 'Registrar análise' }).click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toEqual([{ resultado: 'APROVADO_30' }])
		await expect(page.getByText('Aprovado · 30% do imóvel · 28/09 · Gabriel Paiva')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Registrar análise de crédito' })).toHaveCount(0)
		// o resto segue só leitura para o Gerente
		await expect(page.getByRole('button', { name: 'Cadastrar simulação' })).toHaveCount(0)
	})

	test('C02 com a API de antes da task: sem a ação, a tela abre como antes', async ({ page }) => {
		await entrar(page, { apiAntiga: true })
		await expect(page.getByRole('button', { name: 'Cadastrar nova simulação' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Registrar análise de crédito' })).toHaveCount(0)
	})
})
