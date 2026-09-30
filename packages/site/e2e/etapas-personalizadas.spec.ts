import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 67 · Etapas personalizadas na linha do tempo (decisão 9 da supertask de 29/09). O corretor na
 * B08 e o correspondente na C02 escrevem uma anotação curta ("Adicionar etapa"); ela aparece
 * intercalada nas etapas oficiais pela data, com o selo "Anotação", sem mexer em nenhuma delas.
 *
 * `packages/api` não roda aqui: a API falsa guarda o que o `POST /negociacoes/:id/anotacoes` recebeu
 * e o devolve na leitura seguinte, como `AnotarEtapa` e as leituras da B08 e da C02 fariam. As regras
 * do lado da API (alcance, limite, negociação encerrada, auditoria) estão em `AnotarEtapa.test.ts`.
 */

const API = 'http://localhost:3101'
const NEGOCIACAO = '00000000-0000-4000-8000-00000000000a'
const CLIENTE = '00000000-0000-4000-8000-00000000000c'
const PROCESSO = '00000000-0000-4000-8000-00000000c002'
const CORRETOR = { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }
const CORRESPONDENTE = { id: 'corresp-e2e', nome: 'Bruno Sales', papel: 'CORRESPONDENTE' }

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const PASSOS = [
	'INTERESSE_RECEBIDO',
	'CONTATO_REALIZADO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
	'NEGOCIACAO_INICIADA',
	'FINANCIAMENTO',
	'CONTRATO_ASSINADO',
	'IMOVEL_ENTREGUE',
]

/**
 * O que `GET /hub/admin/clientes/:id` devolve ao corretor da carteira (B16). O Histórico conta os
 * eventos do cliente, e o `anotar_etapa` é um deles: a contagem sobe com cada anotação.
 */
function leituraDaB16(e: Estado) {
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
		contagem: { interesses: 1, documentos: 4, visitas: 1, historico: 12 + e.anotacoes.length },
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
			estado: 'RESERVADA',
		},
		negociacaoId: NEGOCIACAO,
	}
}

type Anotacao = { id: string; texto: string; em: string; autor: string; papel: string }

interface Estado {
	anotacoes: Anotacao[]
	posts: unknown[]
	/** Sem o campo `anotacoes`: a API de antes da task 67. */
	apiAntiga: boolean
	/** O código com que o próximo `POST` recusa; `null` aceita. */
	recusarCom: string | null
	atrasoMs: number
}

/** O que `GET /hub/corretor/negociacoes/:id` devolve: a negociação em financiamento, em 20/09. */
function leituraDaB08(e: Estado) {
	const atual = PASSOS.indexOf('FINANCIAMENTO')
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: CLIENTE,
			cliente: 'Ana Paula Santos',
			unidade: 'Reserva do Vale · T2 · 704',
			valor: '342000.00',
			situacao: 'FINANCIAMENTO',
			iniciadaEm: '2026-08-18T12:00:00.000Z',
		},
		etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		telefone: '83999994821',
		jornada: PASSOS.map((passo, i) => ({
			passo,
			estado: i < atual ? 'feito' : i === atual ? 'atual' : 'futuro',
			em: i <= atual ? `2026-09-${String(10 + i).padStart(2, '0')}T12:00:00.000Z` : null,
			detalhe: null,
		})),
		unidade: { empreendimento: 'Reserva do Vale', bloco: 'T2', numero: '704' },
		financiamento: null,
		pendencia: null,
		documentacaoQueFalta: [],
		contagem: { documentos: 0, visitas: 0 },
		...(e.apiAntiga ? {} : { anotacoes: e.anotacoes }),
	}
}

/** O que `GET /hub/correspondente/processos/:id` devolve: o processo em análise. */
function leituraDaC02(e: Estado) {
	const ordem = [
		'DOCUMENTOS_RECEBIDOS',
		'SIMULACAO',
		'AGUARDANDO_ASSINATURA',
		'DOCUMENTACAO_ENVIADA',
		'EM_ANALISE',
		'CONFORME',
	]
	const atual = ordem.indexOf('EM_ANALISE')
	return {
		processo: {
			id: PROCESSO,
			cliente: 'Ana Paula Santos',
			protocolo: '2026-0841',
			etapa: 'EM_ANALISE',
			naEtapaDesdeEm: '2026-09-27T15:00:00.000Z',
			unidade: 'Reserva do Vale · T2 · 704',
			corretor: 'Marcos Silva',
		},
		contagem: { documentos: 0, simulacoes: 0, retornos: 0 },
		etapas: ordem.map((etapa, i) => ({
			etapa,
			estado: i < atual ? 'feito' : i === atual ? 'atual' : 'futuro',
			em: i <= atual ? `2026-09-${String(20 + i).padStart(2, '0')}T15:00:00.000Z` : null,
		})),
		complemento: {
			documentos: { quantidade: 7, ultimoAnexadoPor: 'Marcos Silva' },
			simulacao: null,
			envio: { protocolo: '2026-0841', enviadoEm: '2026-09-23T15:00:00.000Z' },
			analise: { desdeEm: '2026-09-24T15:00:00.000Z', ultimoRetornoEm: null },
		},
		acoes: ['REGISTRAR_CONFORMIDADE', 'REGISTRAR_INCONFORMIDADE'],
		limiteDeArquivoMb: 10,
		simulacoes: [],
		retornos: [],
		documentos: [],
		...(e.apiAntiga ? {} : { negociacaoId: NEGOCIACAO, podeAnotar: true, anotacoes: e.anotacoes }),
	}
}

async function montarApi(
	page: Page,
	quem: typeof CORRETOR | typeof CORRESPONDENTE,
	inicial: Partial<Estado> = {},
) {
	const estado: Estado = {
		anotacoes: [],
		posts: [],
		apiAntiga: false,
		recusarCom: null,
		atrasoMs: 0,
		...inicial,
	}
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname

		if (caminho === '/equipe/me') return responder(route, 200, quem)
		if (caminho === `/hub/corretor/negociacoes/${NEGOCIACAO}`)
			return responder(route, 200, leituraDaB08(estado))
		if (caminho === `/hub/admin/clientes/${CLIENTE}`) return responder(route, 200, leituraDaB16(estado))
		if (caminho === `/hub/correspondente/processos/${PROCESSO}`)
			return responder(route, 200, leituraDaC02(estado))
		if (caminho === `/negociacoes/${NEGOCIACAO}/anotacoes` && req.method() === 'POST') {
			const corpo = req.postDataJSON() as { texto: string }
			estado.posts.push(corpo)
			if (estado.atrasoMs) await new Promise(r => setTimeout(r, estado.atrasoMs))
			if (estado.recusarCom) return responder(route, 409, { error: estado.recusarCom })
			const anotacao = {
				id: `a${estado.anotacoes.length + 1}`,
				texto: corpo.texto,
				// depois da última etapa alcançada nas duas leituras (15/09 na B08, 24/09 na C02)
				em: '2026-09-28T12:00:00.000Z',
				autor: quem.nome,
				papel: quem.papel,
			}
			estado.anotacoes.push(anotacao)
			return responder(route, 201, { id: anotacao.id, em: anotacao.em })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	return estado
}

async function entrar(
	page: Page,
	quem: typeof CORRETOR | typeof CORRESPONDENTE,
	inicial: Partial<Estado> = {},
) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const api = await montarApi(page, quem, inicial)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	return api
}

const dialogo = (page: Page) => page.getByRole('dialog', { name: 'Adicionar etapa' })
const linhas = (page: Page) => page.locator('.dwhub-linha-tempo > li')

test.describe('Etapas personalizadas na linha do tempo (task 67)', () => {
	test('B08: o corretor adiciona uma etapa, que entra na linha do tempo depois da atual', async ({
		page,
	}) => {
		const api = await entrar(page, CORRETOR, {
			atrasoMs: 800,
			anotacoes: [
				{
					id: 'antiga',
					texto: 'Cliente pediu para esperar o 13º',
					em: '2026-09-12T18:00:00.000Z',
					autor: 'Bruno Sales',
					papel: 'CORRESPONDENTE',
				},
			],
		})
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
		// a que já existia é de 12/09 às 18h: depois da visita (12/09 ao meio-dia), antes da unidade (13/09)
		await expect(linhas(page).nth(3)).toContainText('Anotação Cliente pediu para esperar o 13º')
		await expect(linhas(page).nth(3)).toContainText('12/09 · Bruno Sales · correspondente')

		await page.getByRole('button', { name: 'Adicionar etapa' }).click()
		const primario = dialogo(page).getByRole('button', { name: 'Adicionar à linha do tempo' })
		await expect(primario).toBeDisabled()
		const caixa = dialogo(page).getByLabel('Etapa')
		await caixa.fill(`  ${'a'.repeat(141)}  `)
		await expect(dialogo(page)).toContainText('Use até 140 caracteres (tem 141).')
		await expect(primario).toBeDisabled()

		await caixa.fill('  Cartório marcado\n para sexta  ')
		await expect(dialogo(page)).toContainText('27 de 140 caracteres')
		// dois cliques colados: a trava do `useAcao` deixa sair um POST só
		await primario.dblclick()
		await expect(dialogo(page).getByRole('button', { name: 'Salvando…' })).toHaveAttribute(
			'aria-busy',
			'true',
		)
		await expect(caixa).toHaveAttribute('readonly', '')

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toEqual([{ texto: 'Cartório marcado para sexta' }])
		await expect(page.locator('.dwhub-aviso-flutuante')).toHaveText('Etapa adicionada à linha do tempo.')
		// depois do financiamento (a atual, 15/09) e antes das que não chegaram
		const titulos = await linhas(page).locator('strong').allInnerTexts()
		expect(titulos.slice(6, 8)).toEqual([
			'Financiamento em andamento',
			'Anotação Cartório marcado para sexta',
		])
		expect(titulos[8]).toBe('Contrato assinado')
		await expect(page.locator('.dwhub-linha-tempo > li[data-anotacao]')).toHaveCount(2)
	})

	test('B08: com a negociação encerrada por outra aba, o diálogo fecha e o erro fica na tela', async ({
		page,
	}) => {
		const api = await entrar(page, CORRETOR, { recusarCom: 'NEGOCIACAO_ENCERRADA' })
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

		await page.getByRole('button', { name: 'Adicionar etapa' }).click()
		await dialogo(page).getByLabel('Etapa').fill('Cliente desistiu?')
		await dialogo(page).getByRole('button', { name: 'Adicionar à linha do tempo' }).click()

		await expect(dialogo(page)).toHaveCount(0)
		await expect(page.locator('.dwhub-erro-flutuante')).toHaveText(
			'A negociação foi encerrada e não recebe mais etapas. Atualize a página.',
		)
		expect(api.posts).toHaveLength(1)
	})

	test('B08 com a API de antes da task: a linha do tempo abre e não oferece adicionar etapa', async ({
		page,
	}) => {
		await entrar(page, CORRETOR, { apiAntiga: true })
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

		await expect(linhas(page)).toHaveCount(PASSOS.length)
		await expect(page.getByRole('button', { name: 'Adicionar etapa' })).toHaveCount(0)
	})

	/**
	 * Review independente da #179: como as outras escritas da B08, a anotação avisa a B16 (`aoMudar`),
	 * que relê o cliente e espera a releitura. Este teste não reprova sem o `aoMudar`: a escrita que dá
	 * certo já relê as leituras montadas (`chamarApi`, anexo B, item 18). Fica como guarda do resultado.
	 */
	test('B16: adicionar etapa na aba Negociação relê o cliente, e o Histórico conta o evento', async ({
		page,
	}) => {
		const api = await entrar(page, CORRETOR)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)
		const historico = page.getByRole('tab', { name: /Histórico/ })
		await expect(historico).toContainText('12')

		await page.getByRole('tab', { name: /Negociação/ }).click()
		await page.getByRole('button', { name: 'Adicionar etapa' }).click()
		await dialogo(page).getByLabel('Etapa').fill('Cliente viaja até o dia 10')
		await dialogo(page).getByRole('button', { name: 'Adicionar à linha do tempo' }).click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toHaveLength(1)
		await expect(historico).toContainText('13')
	})

	test('C02: o correspondente adiciona uma etapa na aba Etapas', async ({ page }) => {
		const api = await entrar(page, CORRESPONDENTE)
		await page.goto(`/dwhub/financiamentos/${PROCESSO}`)

		await page.getByRole('button', { name: 'Adicionar etapa' }).click()
		await expect(dialogo(page)).toContainText('Ana Paula Santos · Reserva do Vale · T2 · 704')
		await dialogo(page).getByLabel('Etapa').fill('Banco pediu a certidão atualizada')
		await dialogo(page).getByRole('button', { name: 'Adicionar à linha do tempo' }).click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.posts).toEqual([{ texto: 'Banco pediu a certidão atualizada' }])
		// depois de "Em análise" (a atual, 24/09) e antes da conformidade, que não chegou
		const titulos = await linhas(page).locator('strong').allInnerTexts()
		expect(titulos.slice(4)).toEqual([
			'Em análise',
			'Anotação Banco pediu a certidão atualizada',
			'Conformidade',
		])
		await expect(linhas(page).nth(5)).toContainText('28/09 · Bruno Sales · correspondente')
	})
})
