import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 71 · O follow-up mensal. A B01 do corretor leva ao follow-up do dia; a lista registra o contato
 * (o próximo em 30 dias, ou o fim) e, na recusa de linha velha, relê e diz o que houve; o Gerente chega
 * pela A02 e vê o corretor de cada um; o cancelamento marcado "pela parcela" diz se o follow-up foi
 * agendado. `packages/api` não roda aqui: a API é falsa.
 */

const API = 'http://localhost:3101'
const CLIENTE = '00000000-0000-4000-8000-00000000000c'
const NEGOCIACAO = '00000000-0000-4000-8000-00000000000a'
const F1 = '11111111-1111-4111-8111-111111111111'

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const item = (troca: Record<string, unknown> = {}) => ({
	id: F1,
	clienteId: CLIENTE,
	cliente: 'Jéssica Oliveira',
	telefone: '83999124477',
	motivo: 'CREDITO_CONDICIONADO',
	condicao: 'Entrada de 20%',
	proximoContatoEm: '2026-10-30',
	situacao: 'HOJE',
	contatos: 0,
	ultimoContatoEm: null,
	corretor: { id: 'corretor-e2e', nome: 'Marcos Silva' },
	daCarteira: true,
	...troca,
})

interface Api {
	itens: ReturnType<typeof item>[]
	contatos: unknown[]
	cancelamentos: unknown[]
	/** O que o `POST /follow-ups/:id/contato` responde; sem ele, o próximo em 30 dias. */
	recusa?: { status: number; codigo: string }
	/** A API de antes da task 71: o cancelamento responde sem `followUpId`. */
	apiDeAntes?: boolean
	/** Segura a resposta do cancelamento, em ms: o diálogo fica no meio do envio. */
	atrasoDoCancelamento?: number
}

async function entrar(page: Page, papel: 'CORRETOR' | 'GERENTE', api: Api) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel })
		if (caminho === '/hub/corretor/visao-geral')
			return responder(route, 200, {
				clientes: { total: 1, novosNoPeriodo: 0 },
				negociacoes: { ativas: 0, aguardandoCaixa: 0 },
				precisaDeVoce: { total: 1, vencendoHoje: 0 },
				fila: [
					{
						tipo: 'FOLLOW_UP',
						clienteId: CLIENTE,
						cliente: 'Jéssica Oliveira',
						detalhe: 'Follow-up · crédito condicionado · fale com o cliente',
						desdeEm: new Date().toISOString(),
						href: '/dwhub/follow-ups',
					},
				],
			})
		if (caminho === '/follow-ups')
			return responder(route, 200, {
				itens: api.itens,
				contagem: {
					total: api.itens.length,
					hoje: api.itens.filter(i => i.situacao === 'HOJE').length,
					atrasados: 0,
				},
			})
		if (caminho === `/follow-ups/${F1}/contato`) {
			api.contatos.push(req.postDataJSON())
			if (api.recusa) {
				api.itens = []
				return responder(route, api.recusa.status, { error: api.recusa.codigo })
			}
			api.itens = [item({ proximoContatoEm: '2026-11-29', situacao: 'AGENDADO', contatos: 1 })]
			return responder(route, 200, { estado: 'ATIVO', proximoContatoEm: '2026-11-29', contatos: 1 })
		}
		if (caminho.startsWith('/hub/dono/leads') || caminho.startsWith('/hub/gerente/leads'))
			return responder(route, 200, {
				indicadores: {
					naFila: 0,
					novosNaSemana: 0,
					contatoPendente: 0,
					vencendoOPrazo: 0,
					recuperadosNoMes: 0,
					recuperadosSobreContatados: 0,
				},
				prazoDeContatoDias: 2,
				contagem: {
					TODOS: 0,
					NOVO: 0,
					CONTATO_PENDENTE: 0,
					CONTATO_REALIZADO: 0,
					EM_AVALIACAO: 0,
					RECUPERADO: 0,
				},
				corretores: [],
				correspondentes: [],
				leads: [],
			})
		if (caminho === `/hub/admin/negociacoes/${NEGOCIACAO}`)
			return responder(route, 200, {
				negociacao: {
					id: NEGOCIACAO,
					cliente: 'Ana Paula Santos',
					unidade: 'Reserva do Vale · T2 · 704',
					corretor: 'Marcos Silva',
					valor: '342000.00',
					situacao: api.cancelamentos.length ? 'CANCELADA' : 'CONTRATO_ASSINADO',
					iniciadaEm: '2026-08-18T12:00:00.000Z',
				},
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
			})
		if (caminho === `/negociacoes/${NEGOCIACAO}/cancelamento`) {
			if (api.atrasoDoCancelamento) await new Promise(r => setTimeout(r, api.atrasoDoCancelamento))
			api.cancelamentos.push(req.postDataJSON())
			return responder(
				route,
				200,
				api.apiDeAntes
					? { etapa: 'CANCELADA', processoEncerradoId: null }
					: {
							etapa: 'CANCELADA',
							processoEncerradoId: null,
							followUpId: F1,
							followUpNovo: true,
							proximoContatoEm: '2026-10-30',
						},
			)
		}
		if (/visao-geral$/.test(caminho)) return route.fulfill({ status: 500, headers: CORS, body: '' })
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const novaApi = (troca: Partial<Api> = {}): Api => ({
	itens: [item()],
	contatos: [],
	cancelamentos: [],
	...troca,
})

test('o corretor sai da fila do dia para o follow-up e agenda o próximo contato', async ({ page }) => {
	const api = novaApi()
	await entrar(page, 'CORRETOR', api)

	await expect(page.getByText('Follow-up · crédito condicionado · fale com o cliente')).toBeVisible()
	await page.getByText('Follow-up · crédito condicionado · fale com o cliente').click()
	await expect(page).toHaveURL(/\/dwhub\/follow-ups$/)

	const linha = page.locator('.dwhub-tabela-linha').filter({ hasText: 'Jéssica Oliveira' })
	await expect(linha).toContainText('30/10/2026')
	await expect(linha).toContainText('Hoje')
	await expect(linha.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
		'href',
		'https://wa.me/5583999124477',
	)

	await linha.getByRole('button', { name: 'Registrar contato' }).click()
	const dialogo = page.getByRole('dialog')
	await expect(dialogo).toContainText('Jéssica Oliveira · Crédito condicionado')
	await expect(dialogo.getByRole('button', { name: 'Registrar contato' })).toBeDisabled()
	await dialogo.getByLabel('Como foi o contato').selectOption('PROXIMO')
	await dialogo.getByRole('button', { name: 'Registrar contato' }).click()

	await expect(dialogo).toHaveCount(0)
	expect(api.contatos).toEqual([{ desfecho: 'PROXIMO' }])
	await expect(linha).toContainText('29/11/2026')
	await expect(linha).toContainText('Agendado')
})

test('o cliente que voltou a negociar: a recusa fecha o diálogo, relê a lista e explica', async ({
	page,
}) => {
	const api = novaApi({ recusa: { status: 409, codigo: 'FOLLOW_UP_RETOMADO' } })
	await entrar(page, 'CORRETOR', api)
	await page.goto('/dwhub/follow-ups')

	await page.getByRole('button', { name: 'Registrar contato' }).click()
	await page.getByRole('dialog').getByLabel('Como foi o contato').selectOption('SEM_INTERESSE')
	await page.getByRole('dialog').getByRole('button', { name: 'Registrar contato' }).click()

	await expect(page.getByRole('dialog')).toHaveCount(0)
	await expect(page.locator('.dwhub-erro-flutuante')).toHaveText(
		'O cliente voltou a negociar, e o follow-up saiu da lista.',
	)
	await expect(page.getByText('Nenhum cliente em follow-up agora.')).toBeVisible()
})

test('o Gerente chega pela A02 e vê o corretor de cada follow-up', async ({ page }) => {
	const api = novaApi({ itens: [item({ corretor: null, daCarteira: true })] })
	await entrar(page, 'GERENTE', api)
	await page.goto('/dwhub/leads/lista')

	await page.getByRole('link', { name: 'Follow-up mensal' }).click()
	await expect(page).toHaveURL(/\/dwhub\/follow-ups$/)
	await expect(page.locator('thead th', { hasText: 'CORRETOR' })).toBeVisible()
	// sem corretor ativo, o follow-up é do Gerente
	await expect(page.locator('.dwhub-tabela-linha').filter({ hasText: 'Jéssica Oliveira' })).toContainText(
		'Gerente',
	)
})

/** Task 46: a casca dos diálogos da negociação (B08, A06), feita à mão, ganhou o que o `aria-modal` promete. */
test('pelo teclado, o cancelamento abre com o foco dentro, o Esc volta sem cancelar e devolve o foco', async ({
	page,
}) => {
	const api = novaApi({ apiDeAntes: false })
	await entrar(page, 'GERENTE', api)
	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

	const botao = page.getByRole('button', { name: 'Cancelar negociação' })
	await botao.focus()
	await page.keyboard.press('Enter')
	const dialogo = page.getByRole('dialog', { name: 'Cancelar negociação' })
	await expect(dialogo).toBeVisible()
	const focoDentro = () => dialogo.evaluate(el => el.contains(document.activeElement))
	await expect.poll(focoDentro).toBe(true)
	for (let i = 0; i < 6; i++) {
		await page.keyboard.press('Tab')
		expect(await focoDentro()).toBe(true)
	}

	await page.keyboard.press('Escape')
	await expect(dialogo).toHaveCount(0)
	await expect(botao).toBeFocused()
	expect(api.cancelamentos).toEqual([])
})

/** Review da task 46: nenhum teste provava que o Esc não fecha o diálogo no meio do envio. */
test('no meio do cancelamento, o Esc não fecha o diálogo', async ({ page }) => {
	const api = novaApi({ atrasoDoCancelamento: 1_500 })
	await entrar(page, 'GERENTE', api)
	await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

	await page.getByRole('button', { name: 'Cancelar negociação' }).click()
	const dialogo = page.getByRole('dialog', { name: 'Cancelar negociação' })
	await dialogo.getByLabel(/Motivo/).fill('O cliente desistiu')
	await dialogo.getByRole('button', { name: 'Cancelar negociação' }).click()

	await page.keyboard.press('Escape')
	await expect(dialogo).toBeVisible()
	expect(api.cancelamentos).toEqual([])

	await expect(dialogo).toHaveCount(0, { timeout: 5_000 })
	expect(api.cancelamentos).toHaveLength(1)
})

for (const apiDeAntes of [false, true])
	test(`o cancelamento pela parcela ${apiDeAntes ? 'com a API de antes diz que o follow-up não foi agendado' : 'agenda o follow-up e avisa'}`, async ({
		page,
	}) => {
		const api = novaApi({ apiDeAntes })
		await entrar(page, 'GERENTE', api)
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

		await page.getByRole('button', { name: 'Cancelar negociação' }).click()
		const dialogo = page.getByRole('dialog')
		await dialogo.getByLabel(/Motivo/).fill('A parcela não coube na renda')
		await dialogo.getByText(/pelo valor da parcela/).click()
		await dialogo.getByRole('button', { name: 'Cancelar negociação' }).click()

		await expect(dialogo).toHaveCount(0)
		expect(api.cancelamentos).toEqual([
			{ motivo: 'A parcela não coube na renda', desistenciaPelaParcela: true },
		])
		if (apiDeAntes)
			await expect(page.locator('.dwhub-erro-flutuante')).toContainText('o follow-up não foi agendado')
		else
			await expect(page.getByRole('status')).toContainText(
				'O próximo contato do follow-up fica para 30/10/2026.',
			)
	})
