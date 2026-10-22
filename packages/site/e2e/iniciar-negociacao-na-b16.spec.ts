import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * 106.4 · "A negociação nasce direto, sem passar pela lista" (decisão do P.O. de 22/10). Com o único interesse
 * vivo do cliente e o andar dele, o "Iniciar negociação" da B16 é a escrita (`POST /negociacoes/direta`, com o
 * empreendimento e o andar do interesse) e leva à B08 da negociação nova. A recusa e a falha depois do commit
 * releem a B16 e ficam no card do próximo passo.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const CLIENTE = '66666666-6666-4666-8666-666666666666'
const EMPREENDIMENTO = '77777777-7777-4777-8777-777777777777'
const NEGOCIACAO = 'negociacao-nova-1'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const B16 = {
	cliente: {
		id: CLIENTE,
		nome: 'Bruno Sales',
		cpf: '123.456.789-00',
		telefone: null,
		telefoneParaContato: null,
		desdeEm: '2026-08-01T12:00:00.000Z',
		etapa: 'INTERESSE_RECEBIDO',
		creditoPendente: false,
	},
	contagem: { interesses: 1, documentos: 0, visitas: 0, historico: 0 },
	jornada: [],
	responsaveis: [{ papel: 'CORRETOR', nome: 'Ana Lima' }],
	unidade: null,
	interesseVivoUnico: { id: 'interesse-1', empreendimentoId: EMPREENDIMENTO, preferenciaAndar: 'TERREO' },
	negociacaoId: null,
}

/** A resposta do `POST /negociacoes/direta`: o status e o corpo, e quanto ela demora. */
type RespostaDaDireta = { status: number; corpo: unknown; atrasoMs?: number }

/** A B16 de quem já negocia: a negociação aberta em outra aba, que a releitura depois do 409 traz. */
const B16_COM_NEGOCIACAO = {
	...B16,
	cliente: { ...B16.cliente, etapa: 'NEGOCIACAO_INICIADA' },
	interesseVivoUnico: null,
	negociacaoId: 'negociacao-de-outra-aba',
}

/** A leitura da negociação que o card do próximo passo faz: falta a renda, o passo é "Declarar a renda". */
const NEGOCIACAO_SEM_RENDA = { etapa: 'INICIADA', financiamento: null, documentacaoQueFalta: ['RENDA'] }

async function montar(
	page: Page,
	{
		papel = 'CORRETOR',
		direta = { status: 201, corpo: { id: NEGOCIACAO } } as RespostaDaDireta,
		/** A B16 que a API devolve depois do POST; antes dele, a de sempre. */
		depoisDoPedido = B16 as unknown,
	} = {},
) {
	const pedidos: unknown[] = []
	const leituras = { b16: 0 }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') return responder(route, 200, { id: 'e2e', nome: 'Ana Lima', papel })
		if (caminho === `/hub/admin/clientes/${CLIENTE}`) {
			leituras.b16++
			return responder(route, 200, pedidos.length ? depoisDoPedido : B16)
		}
		if (caminho === '/hub/corretor/negociacoes/negociacao-de-outra-aba')
			return responder(route, 200, NEGOCIACAO_SEM_RENDA)
		if (caminho === '/negociacoes/direta' && req.method() === 'POST') {
			pedidos.push(req.postDataJSON())
			if (direta.atrasoMs) await new Promise(r => setTimeout(r, direta.atrasoMs))
			return responder(route, direta.status, direta.corpo)
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	return { pedidos, leituras }
}

async function entrarNaB16(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto(`/dwhub/clientes/${CLIENTE}`)
	await expect(page.getByText('Bruno Sales').first()).toBeVisible()
}

const iniciar = (page: Page) => page.getByRole('button', { name: 'Iniciar negociação' })

test.describe('B16 · "Iniciar negociação" abre direto com o único interesse vivo (106.4)', () => {
	test('o clique abre a negociação com o empreendimento e o andar do interesse e leva à B08 dela', async ({
		page,
	}) => {
		const { pedidos } = await montar(page)
		await entrarNaB16(page)
		// não há o que escolher: o card diz que a negociação abre no imóvel do interesse
		await expect(page.getByText('Abra a negociação no imóvel que o cliente escolheu.')).toBeVisible()

		await iniciar(page).click()
		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${NEGOCIACAO}$`))
		expect(pedidos).toEqual([
			{ clienteId: CLIENTE, empreendimentoId: EMPREENDIMENTO, preferenciaAndar: 'TERREO' },
		])
	})

	test('o duplo clique manda um POST só, e o botão gira enquanto espera', async ({ page }) => {
		const { pedidos } = await montar(page, {
			direta: { status: 201, corpo: { id: NEGOCIACAO }, atrasoMs: 800 },
		})
		await entrarNaB16(page)

		await iniciar(page).dblclick()
		await expect(iniciar(page)).toHaveAttribute('aria-busy', 'true')
		await expect(page).toHaveURL(new RegExp(`/dwhub/negociacoes/${NEGOCIACAO}$`))
		expect(pedidos).toHaveLength(1)
	})

	test('a recusa (409) relê a B16 e mostra o texto no card, com o botão na tela', async ({ page }) => {
		const { pedidos, leituras } = await montar(page, {
			direta: { status: 409, corpo: { error: 'VISITA_AGENDADA_EM_ABERTO' } },
		})
		await entrarNaB16(page)
		const antes = leituras.b16

		await iniciar(page).click()
		await expect(page.getByRole('alert').filter({ hasText: 'Há uma visita agendada' })).toHaveText(
			'Há uma visita agendada para esse imóvel. Conclua ou cancele a visita em Interesses antes de abrir.',
		)
		await expect.poll(() => leituras.b16).toBeGreaterThan(antes)
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(iniciar(page)).toBeVisible()
		// o botão não usa `disabled` ao girar: o foco fica nele
		await expect(iniciar(page)).toBeFocused()
		expect(pedidos).toHaveLength(1)
	})

	/**
	 * A negociação foi aberta em outra aba: a releitura traz a B16 já em outra etapa, o card troca de passo e o
	 * botão que tinha o foco sai da tela. O texto da recusa não fica no passo novo, e o foco vai ao título do card.
	 */
	test('a recusa que a releitura troca de passo (409 CLIENTE_JA_NEGOCIA) limpa o texto e põe o foco no título do card', async ({
		page,
	}) => {
		await montar(page, {
			direta: { status: 409, corpo: { error: 'CLIENTE_JA_NEGOCIA' } },
			depoisDoPedido: B16_COM_NEGOCIACAO,
		})
		await entrarNaB16(page)

		await iniciar(page).click()
		await expect(page.getByRole('button', { name: 'Declarar renda' })).toBeVisible()
		await expect(iniciar(page)).toHaveCount(0)
		await expect(page.getByText('Este cliente já tem uma negociação aberta')).toHaveCount(0)
		await expect(page.getByRole('heading', { name: 'Próximo passo' })).toBeFocused()
	})

	test('a falha depois do commit (500) relê a B16 e não convida a repetir', async ({ page }) => {
		const { leituras } = await montar(page, {
			direta: { status: 500, corpo: { error: 'AUDITORIA_NAO_REGISTRADA' } },
		})
		await entrarNaB16(page)
		const antes = leituras.b16

		await iniciar(page).click()
		const alerta = page.getByRole('alert').filter({ hasText: 'pode já ter sido concluído' })
		await expect(alerta).toHaveText(
			'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo.',
		)
		await expect(alerta).not.toContainText('Tente de novo')
		await expect.poll(() => leituras.b16).toBeGreaterThan(antes)
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
	})

	test('o Gerente vê a B16 só leitura: sem "Iniciar negociação"', async ({ page }) => {
		const { pedidos } = await montar(page, { papel: 'GERENTE' })
		await entrarNaB16(page)

		await expect(iniciar(page)).toHaveCount(0)
		expect(pedidos).toHaveLength(0)
	})
})
