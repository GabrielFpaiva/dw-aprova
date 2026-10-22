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

/** Nada falta e não há processo: o passo é "Enviar ao correspondente", com o "Documentação anexada". */
const NEGOCIACAO_PARA_SINALIZAR = { etapa: 'INICIADA', financiamento: null, documentacaoQueFalta: [] }

async function montar(
	page: Page,
	{
		papel = 'CORRETOR',
		direta = { status: 201, corpo: { id: NEGOCIACAO } } as RespostaDaDireta,
		/** A B16 da chegada à tela. */
		inicial = B16 as unknown,
		/** A B16 que a API devolve depois do POST; antes dele, a de chegada. */
		depoisDoPedido = undefined as unknown,
		/** A negociação que o card lê. */
		negociacao = NEGOCIACAO_SEM_RENDA as unknown,
		/** A resposta do "Documentação anexada" (`POST /negociacoes/:id/documentacao-anexada`). */
		sinalizar = { status: 200, corpo: {} } as RespostaDaDireta,
		/** Depois do POST, as leituras da B16 e da negociação respondem 500: a releitura falha. */
		releituraFalha = false,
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
			if (releituraFalha && pedidos.length) return responder(route, 500, { error: 'ERRO_INTERNO' })
			return responder(route, 200, pedidos.length ? (depoisDoPedido ?? inicial) : inicial)
		}
		if (caminho === '/hub/corretor/negociacoes/negociacao-de-outra-aba') {
			if (releituraFalha && pedidos.length) return responder(route, 500, { error: 'ERRO_INTERNO' })
			return responder(route, 200, negociacao)
		}
		if (caminho === '/negociacoes/negociacao-de-outra-aba/documentacao-anexada' && req.method() === 'POST') {
			pedidos.push(caminho)
			return responder(route, sinalizar.status, sinalizar.corpo)
		}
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
		// o id do interesse deixa a API conferir que ele ainda é o único vivo (review da #332)
		expect(pedidos).toEqual([
			{
				clienteId: CLIENTE,
				empreendimentoId: EMPREENDIMENTO,
				preferenciaAndar: 'TERREO',
				interesseId: 'interesse-1',
			},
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
	 * Review da #332: outra aba registrou um segundo interesse depois da leitura da B16, e a API recusa abrir pelo
	 * interesse velho. A B16 relida não tem mais o único vivo: o card fica, com o texto que manda conferir a página, e
	 * o botão agora leva à B10 (escolher com o cliente), sem repetir o pedido velho.
	 */
	test('a recusa 409 INTERESSE_MUDOU relê a B16 e manda conferir a página, sem repetir o pedido velho', async ({
		page,
	}) => {
		const { pedidos, leituras } = await montar(page, {
			direta: { status: 409, corpo: { error: 'INTERESSE_MUDOU' } },
			depoisDoPedido: { ...B16, interesseVivoUnico: null },
		})
		await entrarNaB16(page)
		const antes = leituras.b16

		await iniciar(page).click()
		await expect(page.getByRole('alert').filter({ hasText: 'O interesse do cliente mudou' })).toHaveText(
			'O interesse do cliente mudou. Confira a página antes de abrir a negociação.',
		)
		await expect.poll(() => leituras.b16).toBeGreaterThan(antes)
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		// relida sem o único vivo, a B16 deixa de abrir direto: o card volta ao "escolha com o cliente"
		await expect(page.getByText('Escolha o imóvel e o andar com o cliente para começar.')).toBeVisible()
		await expect(iniciar(page)).toBeFocused()
		expect(pedidos).toHaveLength(1)
	})

	/**
	 * Review da #332: a recusa da pré-aprovação do app (409 CREDITO_NAO_LIBERADO, `motivo: PRE_APROVACAO`) e a B16
	 * relida já esperando a pré-aprovação. O card do próximo passo dava lugar ao "Quem cuida", e o texto da recusa
	 * sumia com ele; agora o card fica, sem o botão, com o texto, e o foco vai ao título dele.
	 */
	test('a recusa cuja releitura liga a espera da pré-aprovação mantém o texto no card, com o foco no título', async ({
		page,
	}) => {
		const { pedidos } = await montar(page, {
			direta: { status: 409, corpo: { error: 'CREDITO_NAO_LIBERADO', motivo: 'PRE_APROVACAO' } },
			depoisDoPedido: { ...B16, cliente: { ...B16.cliente, preAprovacaoPendente: true } },
		})
		await entrarNaB16(page)

		await iniciar(page).click()
		await expect(page.getByText('espera a pré-aprovação')).toBeVisible()
		await expect(page.getByRole('alert').filter({ hasText: 'A pré-aprovação do cliente' })).toHaveText(
			'A pré-aprovação do cliente no app ainda não saiu. A negociação abre depois dela.',
		)
		await expect(page.getByRole('heading', { name: 'Próximo passo' })).toBeFocused()
		expect(pedidos).toHaveLength(1)
	})

	/**
	 * Review da #332: o texto da recusa fica durante a espera da pré-aprovação, mas não depois dela. O Gerente libera
	 * em outra tela, a B16 relê ao voltar o foco, e o card volta a "Iniciar a negociação" com o botão ativo: o texto
	 * velho ("…ainda não saiu…") sai junto com a espera.
	 */
	test('o fim da espera da pré-aprovação, relido ao voltar o foco, tira o texto da recusa', async ({
		page,
	}) => {
		test.setTimeout(60_000)
		await montar(page, {
			direta: { status: 409, corpo: { error: 'CREDITO_NAO_LIBERADO', motivo: 'PRE_APROVACAO' } },
			depoisDoPedido: { ...B16, cliente: { ...B16.cliente, preAprovacaoPendente: true } },
		})
		await entrarNaB16(page)
		const recusa = page.getByRole('alert').filter({ hasText: 'A pré-aprovação do cliente' })

		await iniciar(page).click()
		await expect(recusa).toBeVisible()

		// o Gerente liberou em outra tela: a próxima leitura da B16 vem sem a espera (a rota registrada depois vale antes)
		const liberada = { leituras: 0 }
		await page.route(`${API}/hub/admin/clientes/${CLIENTE}`, route => {
			if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
			liberada.leituras++
			return responder(route, 200, { ...B16, cliente: { ...B16.cliente, preAprovacaoPendente: false } })
		})
		// a releitura ao voltar o foco espera o intervalo mínimo desde a última: o foco se repete até ela sair
		await expect
			.poll(
				async () => {
					await page.evaluate(() => window.dispatchEvent(new Event('focus')))
					return liberada.leituras
				},
				{ timeout: 20_000, intervals: [1_000] },
			)
			.toBeGreaterThan(0)

		await expect(page.getByText('Abra a negociação no imóvel que o cliente escolheu.')).toBeVisible()
		await expect(iniciar(page)).toBeEnabled()
		await expect(recusa).toHaveCount(0)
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

	/** A negociação nasceu apesar do 500: a B16 relida já a mostra, e o "Iniciar negociação" sai da tela. */
	test('a falha depois do commit (500) relê a B16, que mostra a negociação gravada, sem convidar a repetir', async ({
		page,
	}) => {
		const { leituras } = await montar(page, {
			direta: { status: 500, corpo: { error: 'AUDITORIA_NAO_REGISTRADA' } },
			depoisDoPedido: B16_COM_NEGOCIACAO,
		})
		await entrarNaB16(page)
		const antes = leituras.b16

		await iniciar(page).click()
		await expect(page.getByRole('button', { name: 'Declarar renda' })).toBeVisible()
		await expect(iniciar(page)).toHaveCount(0)
		await expect(page.getByText('Tente de novo')).toHaveCount(0)
		await expect.poll(() => leituras.b16).toBeGreaterThan(antes)
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
		await expect(page.getByRole('heading', { name: 'Próximo passo' })).toBeFocused()
	})

	/**
	 * Revisão da 106.4 (P2 1): a releitura depois da falha também falha. A tela segue com a B16 de antes, então o
	 * "Iniciar negociação" não volta (a negociação pode ter nascido) e o texto manda atualizar a página.
	 */
	test('a falha depois do commit (500) com a releitura caída não religa o botão e manda atualizar a página', async ({
		page,
	}) => {
		const { pedidos } = await montar(page, {
			direta: { status: 500, corpo: { error: 'AUDITORIA_NAO_REGISTRADA' } },
			releituraFalha: true,
		})
		await entrarNaB16(page)

		await iniciar(page).click()
		await expect(page.getByRole('alert').filter({ hasText: 'pode já ter sido concluído' })).toHaveText(
			'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo. Atualize a página para ver a situação de agora.',
		)
		await expect(iniciar(page)).toHaveCount(0)
		await expect(page.getByRole('heading', { name: 'Próximo passo' })).toBeFocused()
		expect(pedidos).toHaveLength(1)
	})

	test('a recusa (409 CLIENTE_JA_NEGOCIA) com a releitura caída não religa o botão e manda atualizar a página', async ({
		page,
	}) => {
		await montar(page, {
			direta: { status: 409, corpo: { error: 'CLIENTE_JA_NEGOCIA' } },
			releituraFalha: true,
		})
		await entrarNaB16(page)

		await iniciar(page).click()
		await expect(page.getByRole('alert').filter({ hasText: 'já tem uma negociação' })).toHaveText(
			'Este cliente já tem uma negociação aberta. Continue por ela, na página do cliente. Atualize a página para ver a situação de agora.',
		)
		await expect(iniciar(page)).toHaveCount(0)
	})

	/** O mesmo no passo seguinte (`agir`): o 409 de tela velha relê, e a releitura caída não religa o botão. */
	test('o 409 do "Documentação anexada" com a releitura caída não religa o botão e manda atualizar a página', async ({
		page,
	}) => {
		const { pedidos } = await montar(page, {
			inicial: B16_COM_NEGOCIACAO,
			negociacao: NEGOCIACAO_PARA_SINALIZAR,
			sinalizar: { status: 409, corpo: { error: 'DOCUMENTACAO_JA_SINALIZADA' } },
			releituraFalha: true,
		})
		await entrarNaB16(page)
		const sinalizar = page.getByRole('button', { name: 'Documentação anexada' })

		await sinalizar.click()
		await expect(page.getByRole('alert').filter({ hasText: 'mudou de etapa' })).toHaveText(
			'A negociação mudou de etapa. Atualize a página para ver a situação de agora.',
		)
		await expect(sinalizar).toHaveCount(0)
		expect(pedidos).toHaveLength(1)
	})

	test('a falha depois do commit no "Documentação anexada", com a releitura caída, não religa o botão', async ({
		page,
	}) => {
		const { pedidos } = await montar(page, {
			inicial: B16_COM_NEGOCIACAO,
			negociacao: NEGOCIACAO_PARA_SINALIZAR,
			sinalizar: { status: 500, corpo: { error: 'AUDITORIA_NAO_REGISTRADA' } },
			releituraFalha: true,
		})
		await entrarNaB16(page)
		const sinalizar = page.getByRole('button', { name: 'Documentação anexada' })

		await sinalizar.click()
		await expect(page.getByRole('alert').filter({ hasText: 'pode já ter sido concluído' })).toHaveText(
			'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo. Atualize a página para ver a situação de agora.',
		)
		await expect(sinalizar).toHaveCount(0)
		await expect(page.getByRole('heading', { name: 'Próximo passo' })).toBeFocused()
		expect(pedidos).toHaveLength(1)
	})

	test('o Gerente vê a B16 só leitura: sem "Iniciar negociação"', async ({ page }) => {
		const { pedidos } = await montar(page, { papel: 'GERENTE' })
		await entrarNaB16(page)

		await expect(iniciar(page)).toHaveCount(0)
		expect(pedidos).toHaveLength(0)
	})
})

const POS_COMMIT =
	'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo.'
const SAIU_DA_VENDA = 'Esse empreendimento saiu da venda. Escolha outro.'
const ATUALIZE = 'Atualize a página para ver a situação de agora.'

/**
 * Revisão da 106.4 (P2 1, sítios da B10): o "Iniciar negociação" (`POST /negociacoes/direta`) e o "Registrar
 * interesse" (`POST /clientes/:id/interesses`) do cartão. A recusa (409) e a falha depois do commit releem o
 * estoque conferindo o resultado. No 500 depois do commit o link não volta a ligar (a ação pode ter sido gravada);
 * na recusa, só volta com o estoque relido. Com a releitura caída, o texto manda atualizar a página.
 */
test.describe('B10 · a ação do cartão depois da recusa ou da falha depois do commit', () => {
	const casos = [
		{
			acao: 'Iniciar negociação',
			rota: '/negociacoes/direta',
			resposta: { status: 409, corpo: { error: 'EMPREENDIMENTO_INDISPONIVEL' } },
			releituraFalha: true,
			texto: `${SAIU_DA_VENDA} ${ATUALIZE}`,
			religa: false,
		},
		{
			acao: 'Iniciar negociação',
			rota: '/negociacoes/direta',
			resposta: { status: 409, corpo: { error: 'EMPREENDIMENTO_INDISPONIVEL' } },
			releituraFalha: false,
			texto: SAIU_DA_VENDA,
			religa: true,
		},
		{
			acao: 'Registrar interesse',
			rota: `/clientes/${CLIENTE}/interesses`,
			resposta: { status: 409, corpo: { error: 'EMPREENDIMENTO_INDISPONIVEL' } },
			releituraFalha: true,
			texto: `${SAIU_DA_VENDA} ${ATUALIZE}`,
			religa: false,
		},
	]

	for (const caso of casos)
		test(`"${caso.acao}" com ${caso.resposta.status} ${caso.resposta.corpo.error}, releitura ${caso.releituraFalha ? 'caída' : 'feita'}: ${caso.religa ? 'o link volta' : 'o link não volta'}`, async ({
			page,
		}) => {
			const pedidos: unknown[] = []
			const leituras = { estoque: 0 }
			await page.route(`${API}/**`, async route => {
				const req = route.request()
				if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
				const caminho = new URL(req.url()).pathname
				if (caminho === '/equipe/me')
					return responder(route, 200, { id: 'e2e', nome: 'Ana Lima', papel: 'CORRETOR' })
				if (caminho === '/hub/admin/imoveis') {
					leituras.estoque++
					if (caso.releituraFalha && pedidos.length) return responder(route, 500, { error: 'ERRO_INTERNO' })
					return responder(route, 200, {
						empreendimentos: [
							{ id: EMPREENDIMENTO, nome: 'Reserva do Vale', valor: '342000.00', capa: null },
						],
					})
				}
				if (caminho === caso.rota && req.method() === 'POST') {
					pedidos.push(req.postDataJSON())
					return responder(route, caso.resposta.status, caso.resposta.corpo)
				}
				return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
			})
			await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
			await page.goto('/dwhub/login')
			await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
			await page.getByLabel('Senha').fill('senha-correta-123')
			await page.getByRole('button', { name: /^Entrar$/ }).click()
			await expect(page).toHaveURL(/\/dwhub$/)
			await page.goto(
				caso.acao === 'Iniciar negociação'
					? `/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${EMPREENDIMENTO}&andar=TERREO`
					: `/dwhub/imoveis?cliente=${CLIENTE}`,
			)
			const cartao = page.getByRole('article', { name: /Reserva do Vale/ })
			if (caso.acao === 'Registrar interesse')
				await cartao.getByLabel('Preferência de andar').selectOption('TERREO')
			const link = cartao.getByText(caso.acao)
			await expect(link).toBeVisible()
			const antes = leituras.estoque

			await link.click()
			await expect(page.locator('.dwhub-erro-flutuante')).toHaveText(caso.texto)
			await expect.poll(() => leituras.estoque).toBeGreaterThan(antes)
			await expect(cartao.locator('[aria-busy="true"]')).toHaveCount(caso.religa ? 0 : 1)
			expect(pedidos).toHaveLength(1)
		})

	/**
	 * Review da #332: o empreendimento recusado era o último do estoque. A releitura traz o estoque vazio e a B10 troca
	 * para o estado vazio, que descartava o texto da recusa; agora ele fica na tela, e o foco não cai no body.
	 */
	test('"Iniciar negociação" com 409 EMPREENDIMENTO_INDISPONIVEL e o estoque relido vazio: o texto aparece no estado vazio', async ({
		page,
	}) => {
		const pedidos: unknown[] = []
		await page.route(`${API}/**`, async route => {
			const req = route.request()
			if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
			const caminho = new URL(req.url()).pathname
			if (caminho === '/equipe/me')
				return responder(route, 200, { id: 'e2e', nome: 'Ana Lima', papel: 'CORRETOR' })
			if (caminho === '/hub/admin/imoveis')
				return responder(route, 200, {
					empreendimentos: pedidos.length
						? []
						: [{ id: EMPREENDIMENTO, nome: 'Reserva do Vale', valor: '342000.00', capa: null }],
				})
			if (caminho === '/negociacoes/direta' && req.method() === 'POST') {
				pedidos.push(req.postDataJSON())
				return responder(route, 409, { error: 'EMPREENDIMENTO_INDISPONIVEL' })
			}
			return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
		})
		await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
		await page.goto('/dwhub/login')
		await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
		await page.getByLabel('Senha').fill('senha-correta-123')
		await page.getByRole('button', { name: /^Entrar$/ }).click()
		await expect(page).toHaveURL(/\/dwhub$/)
		await page.goto(`/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${EMPREENDIMENTO}&andar=TERREO`)
		const link = page.getByRole('article', { name: /Reserva do Vale/ }).getByText('Iniciar negociação')
		await expect(link).toBeVisible()

		await link.focus()
		await link.click()
		await expect(page.getByText('Nenhum empreendimento à venda ainda.')).toBeVisible()
		await expect(page.locator('.dwhub-erro-flutuante')).toHaveText(SAIU_DA_VENDA)
		// o link que tinha o foco saiu com o estoque: o foco vai ao texto da recusa, e não ao body
		await expect(page.locator('.dwhub-erro-flutuante')).toBeFocused()
		expect(pedidos).toHaveLength(1)
	})

	/**
	 * O 500 depois do commit: a escrita provavelmente aconteceu, e quem mostra o resultado é a B16. A B10 segue o
	 * caminho do sucesso do "Registrar interesse": relê a B16 e vai a ela, com o texto que não convida a repetir.
	 * Antes, a B10 ficava com todos os cartões mudos (a trava vale para todos) e mandava conferir o que não mostra.
	 */
	for (const acao of ['Iniciar negociação', 'Registrar interesse'] as const)
		test(`"${acao}" com 500 depois do commit leva à B16 relida, com o texto que não convida a repetir`, async ({
			page,
		}) => {
			const pedidos: unknown[] = []
			/**
			 * A tela de onde cada leitura da B16 (o detalhe e a aba de interesses) saiu. A B16 lê as duas ao montar: só
			 * a primeira, feita ainda na B10, prova a releitura antes de navegar.
			 */
			const telaDaLeitura = { b16: [] as string[], interesses: [] as string[] }
			await page.route(`${API}/**`, async route => {
				const req = route.request()
				if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
				const caminho = new URL(req.url()).pathname
				if (caminho === '/equipe/me')
					return responder(route, 200, { id: 'e2e', nome: 'Ana Lima', papel: 'CORRETOR' })
				if (caminho === '/hub/admin/imoveis')
					return responder(route, 200, {
						empreendimentos: [
							{ id: EMPREENDIMENTO, nome: 'Reserva do Vale', valor: '342000.00', capa: null },
						],
					})
				if (caminho === `/hub/admin/clientes/${CLIENTE}`) {
					telaDaLeitura.b16.push(new URL(page.url()).pathname)
					return responder(route, 200, B16)
				}
				if (caminho === `/hub/admin/clientes/${CLIENTE}/interesses`) {
					telaDaLeitura.interesses.push(new URL(page.url()).pathname)
					return responder(route, 200, { interesses: [] })
				}
				const rota = acao === 'Iniciar negociação' ? '/negociacoes/direta' : `/clientes/${CLIENTE}/interesses`
				if (caminho === rota && req.method() === 'POST') {
					pedidos.push(req.postDataJSON())
					return responder(route, 500, { error: 'AUDITORIA_NAO_REGISTRADA' })
				}
				return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
			})
			await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
			await page.goto('/dwhub/login')
			await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
			await page.getByLabel('Senha').fill('senha-correta-123')
			await page.getByRole('button', { name: /^Entrar$/ }).click()
			await expect(page).toHaveURL(/\/dwhub$/)
			await page.goto(
				acao === 'Iniciar negociação'
					? `/dwhub/imoveis?cliente=${CLIENTE}&abrir=1&empreendimento=${EMPREENDIMENTO}&andar=TERREO`
					: `/dwhub/imoveis?cliente=${CLIENTE}`,
			)
			const cartao = page.getByRole('article', { name: /Reserva do Vale/ })
			if (acao === 'Registrar interesse')
				await cartao.getByLabel('Preferência de andar').selectOption('TERREO')
			await expect(cartao.getByText(acao)).toBeVisible()

			await cartao.getByText(acao).click()
			await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}$`))
			await expect(page.getByText(POS_COMMIT)).toBeVisible()
			// relida antes de navegar: a primeira leitura de cada uma saiu ainda da B10
			expect(telaDaLeitura.b16[0]).toBe('/dwhub/imoveis')
			expect(telaDaLeitura.interesses[0]).toBe('/dwhub/imoveis')
			expect(pedidos).toHaveLength(1)
		})
})
