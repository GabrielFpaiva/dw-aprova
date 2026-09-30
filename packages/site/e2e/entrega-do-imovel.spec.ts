import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B08 · Registrar a entrega do imóvel (task 12 do backlog, agente A3 da supertask de 29/09).
 *
 * Com o contrato assinado, o corretor confirma a entrega num diálogo, e `PATCH /negociacoes/:id/etapa`
 * leva a negociação a `IMOVEL_ENTREGUE`. `packages/api` não roda aqui: a API falsa guarda a etapa e a
 * devolve na leitura seguinte, como `AvancarEtapa` e a leitura da B08 fariam. Que a transição vende a
 * unidade e encerra é da API (`NegociacaoUsecases.test.ts`, `Negociacao.http.test.ts`).
 */

const API = 'http://localhost:3101'
const CLIENTE = '00000000-0000-4000-8000-00000000000c'
const NEGOCIACAO = '00000000-0000-4000-8000-00000000000a'
const CORRETOR = { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

type Etapa = 'CONTRATO_ASSINADO' | 'IMOVEL_ENTREGUE'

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

/** O que `GET /hub/corretor/negociacoes/:id` devolve depois do contrato: o processo já encerrou. */
function leituraDaB08(etapa: Etapa) {
	const atual = PASSOS.indexOf(etapa === 'IMOVEL_ENTREGUE' ? 'IMOVEL_ENTREGUE' : 'CONTRATO_ASSINADO')
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: CLIENTE,
			cliente: 'Ana Paula Santos',
			unidade: 'Reserva do Vale · T2 · 704',
			valor: '342000.00',
			situacao: etapa === 'IMOVEL_ENTREGUE' ? 'ENTREGUE' : 'CONTRATO_ASSINADO',
			iniciadaEm: '2026-08-18T12:00:00.000Z',
		},
		etapa,
		telefone: '83999994821',
		jornada: PASSOS.map((passo, i) => ({
			passo,
			estado: i < atual || etapa === 'IMOVEL_ENTREGUE' ? 'feito' : i === atual ? 'atual' : 'futuro',
			em: i <= atual ? '2026-09-20T12:00:00.000Z' : null,
			detalhe: null,
		})),
		unidade: { empreendimento: 'Reserva do Vale', bloco: 'T2', numero: '704' },
		financiamento: null,
		pendencia: null,
		documentacaoQueFalta: [],
	}
}

/** O que `GET /hub/admin/clientes/:id` devolve ao corretor da carteira (B16). */
function leituraDaB16() {
	return {
		cliente: {
			id: CLIENTE,
			nome: 'Ana Paula Santos',
			cpf: '123.456.789-09',
			telefone: '(83) 99999-4821',
			telefoneParaContato: '83999994821',
			desdeEm: '2026-08-12T12:00:00.000Z',
			etapa: 'CONTRATO_ASSINADO',
		},
		contagem: { interesses: 1, documentos: 4, visitas: 1, historico: 12 },
		jornada: [],
		responsaveis: [
			{ papel: 'CORRETOR', nome: 'Marcos Silva' },
			{ papel: 'CORRESPONDENTE', nome: 'Rodrigo Caldas' },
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

/**
 * A API falsa. `falha` faz o PATCH responder aquele erro; `atrasoMs` segura a resposta, para o teste
 * do duplo clique ver o botão girando.
 */
async function montarApi(
	page: Page,
	opcoes: { falha?: { status: number; codigo: string }; atrasoMs?: number } = {},
) {
	const estado = { etapa: 'CONTRATO_ASSINADO' as Etapa, patches: [] as unknown[] }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname

		if (caminho === '/equipe/me') return responder(route, 200, CORRETOR)
		if (caminho === `/hub/corretor/negociacoes/${NEGOCIACAO}`)
			return responder(route, 200, leituraDaB08(estado.etapa))
		if (caminho === `/hub/admin/clientes/${CLIENTE}`) return responder(route, 200, leituraDaB16())
		if (caminho === `/negociacoes/${NEGOCIACAO}/etapa` && req.method() === 'PATCH') {
			estado.patches.push(req.postDataJSON())
			if (opcoes.atrasoMs) await new Promise(r => setTimeout(r, opcoes.atrasoMs))
			if (opcoes.falha) return responder(route, opcoes.falha.status, { error: opcoes.falha.codigo })
			estado.etapa = 'IMOVEL_ENTREGUE'
			return responder(route, 200, { etapa: estado.etapa })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	return estado
}

async function entrarComoCorretor(page: Page, opcoes: Parameters<typeof montarApi>[1] = {}) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const api = await montarApi(page, opcoes)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	return api
}

const dialogo = (page: Page) => page.getByRole('dialog', { name: 'Confirmar entrega do imóvel' })

test.describe('B08 · Registrar a entrega do imóvel', () => {
	test('com o contrato assinado, confirma a entrega e a B08 mostra o estado final', async ({ page }) => {
		const api = await entrarComoCorretor(page, { atrasoMs: 1500 })
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)
		await expect(page.getByText('Contrato assinado.')).toBeVisible()

		await page.getByRole('button', { name: 'Atualizar etapa' }).click()
		await expect(dialogo(page)).toContainText('Ana Paula Santos · Reserva do Vale · T2 · 704')
		// dois cliques colados: a trava do `useAcao` deixa sair um PATCH só
		await dialogo(page).getByRole('button', { name: 'Confirmar entrega' }).dblclick()
		const registrando = dialogo(page).getByRole('button', { name: 'Registrando…' })
		await expect(registrando).toHaveAttribute('aria-busy', 'true')
		await expect(registrando).toBeFocused()
		await page.keyboard.press('Escape')
		await expect(dialogo(page)).toBeVisible()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.patches).toEqual([{}])
		await expect(page.locator('.dwhub-aviso-flutuante')).toHaveText(
			'Entrega registrada. A negociação foi concluída.',
		)
		await expect(page.getByText('Imóvel entregue.')).toBeVisible()
		// no estado final, nada mais oferece registrar a entrega
		const atualizar = page.getByRole('button', { name: 'Atualizar etapa' })
		await expect(atualizar).toBeDisabled()
		await expect(atualizar).toHaveAttribute('title', 'O imóvel já foi entregue')
		await expect(page.getByRole('button', { name: /Avisar o Gerente/ })).toHaveCount(0)
	})

	test('o erro da API fica no diálogo, que não fecha, e Cancelar volta sem registrar', async ({ page }) => {
		const api = await entrarComoCorretor(page, {
			falha: { status: 409, codigo: 'TRANSICAO_DE_UNIDADE_INVALIDA' },
		})
		await page.goto(`/dwhub/negociacoes/${NEGOCIACAO}`)

		await page.getByRole('button', { name: 'Atualizar etapa' }).click()
		await dialogo(page).getByRole('button', { name: 'Confirmar entrega' }).click()

		await expect(dialogo(page).getByRole('alert')).toHaveText(
			'A unidade desta negociação não está reservada, e a entrega não pode ser registrada. Avise o Gerente.',
		)
		await expect(dialogo(page).getByRole('button', { name: 'Confirmar entrega' })).toBeEnabled()
		expect(api.patches).toHaveLength(1)

		await dialogo(page).getByRole('button', { name: 'Cancelar' }).click()
		await expect(dialogo(page)).toHaveCount(0)
		await expect(page.getByText('Contrato assinado.')).toBeVisible()

		// reabrir limpa o erro da tentativa anterior
		await page.getByRole('button', { name: 'Atualizar etapa' }).click()
		await expect(dialogo(page).getByRole('alert')).toHaveCount(0)
	})

	test('na B16, o próximo passo leva à entrega e, depois dela, diz que o imóvel foi entregue', async ({
		page,
	}) => {
		const api = await entrarComoCorretor(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)

		await expect(
			page.getByText('Quando entregar as chaves ao cliente, registre a entrega do imóvel.'),
		).toBeVisible()
		await page.getByRole('button', { name: 'Registrar entrega' }).first().click()
		await dialogo(page).getByRole('button', { name: 'Confirmar entrega' }).click()

		await expect(dialogo(page)).toHaveCount(0)
		expect(api.patches).toEqual([{}])
		await expect(page.locator('.dwhub-aviso-flutuante')).toHaveText(
			'Entrega registrada. A negociação foi concluída.',
		)
		// a aba Negociação, sem navbar, já não oferece a entrega
		await expect(page.getByRole('button', { name: 'Registrar entrega' })).toHaveCount(0)

		await page.getByRole('tab', { name: /Resumo/ }).click()
		await expect(page.getByText('A negociação terminou com a entrega do imóvel.')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Registrar entrega' })).toHaveCount(0)
	})
})
