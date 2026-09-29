import { expect, type Page, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Anexo B, item 15: na reunião, corretor e correspondente usam o Hub ao mesmo tempo, e a escrita de
 * um só invalida o cache dele. As leituras vivas (`releSozinha`, em `lib/hub/api.ts`) releem sozinhas
 * a cada `INTERVALO_DA_RELEITURA_MS` e ao voltar o foco à aba. Aqui o "outro usuário" é a API
 * simulada mudando a resposta; o relógio da página é o do Playwright, para não esperar 30 s de verdade.
 */

const PERFIL = { id: 'corresp-e2e', nome: 'Bruno Sales', papel: 'CORRESPONDENTE' }

function visaoGeral(processos: { id: string; cliente: string }[]) {
	return {
		total: processos.length,
		indicadores: {
			esperamVoce: { simular: processos.length, enviar: 0 },
			emAnalise: { total: 0, maisAntigoDesdeEm: null },
			pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
		},
		processos: processos.map(p => ({
			...p,
			unidade: 'Bloco A · 101',
			protocolo: null,
			paradoDesdeEm: new Date().toISOString(),
			situacao: 'SIMULAR',
			acao: 'CADASTRAR_SIMULACAO',
		})),
	}
}

const ANA = { id: '11111111-1111-4111-8111-111111111111', cliente: 'Ana Prado' }
const CARLA = { id: '22222222-2222-4222-8222-222222222222', cliente: 'Carla Dias' }

function processo(protocolo: string | null) {
	const agora = new Date().toISOString()
	return {
		processo: {
			id: ANA.id,
			cliente: ANA.cliente,
			protocolo,
			etapa: 'EM_ANALISE',
			naEtapaDesdeEm: agora,
			unidade: 'Bloco A · 101',
			corretor: 'Paula Reis',
		},
		contagem: { documentos: 0, simulacoes: 0, retornos: 0 },
		etapas: [],
		complemento: {
			documentos: { quantidade: 0, ultimoAnexadoPor: null },
			simulacao: null,
			envio: { protocolo, enviadoEm: null },
			analise: { desdeEm: agora, ultimoRetornoEm: null },
		},
		acoes: ['REGISTRAR_CONFORMIDADE'],
		limiteDeArquivoMb: 10,
		simulacoes: [],
		retornos: [],
		documentos: [],
	}
}

/**
 * Serve `corpo()` no caminho e conta os GETs. `demora` segura a resposta, para ver o que a tela
 * mostra enquanto relê.
 */
function servir(page: Page, caminho: RegExp, corpo: () => unknown, demora = { ms: 0 }): { total: number } {
	const contagem = { total: 0 }
	page.route(caminho, async route => {
		if (route.request().method() === 'GET') contagem.total++
		const resposta = JSON.stringify(corpo())
		if (demora.ms) await new Promise(r => setTimeout(r, demora.ms))
		return route.fulfill({ status: 200, contentType: 'application/json', body: resposta })
	})
	return contagem
}

async function entrar(page: Page) {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('bruno.sales@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

/** A aba some (outra janela, outro app) e volta: o `visibilitychange` que o navegador dispara. */
async function sairEVoltarAAba(page: Page) {
	await page.evaluate(() => {
		const visibilidade = (estado: 'hidden' | 'visible') => {
			Object.defineProperty(document, 'visibilityState', { value: estado, configurable: true })
			document.dispatchEvent(new Event('visibilitychange'))
		}
		visibilidade('hidden')
		visibilidade('visible')
	})
}

test.beforeEach(async ({ page }) => {
	await page.clock.install()
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
})

test('a fila do correspondente mostra sozinha, depois do intervalo, o processo que chegou', async ({
	page,
}) => {
	const perfil = servir(page, /\/equipe\/me$/, () => PERFIL)
	let fila = [ANA]
	const demora = { ms: 0 }
	const leituras = servir(page, /\/hub\/correspondente\/visao-geral$/, () => visaoGeral(fila), demora)

	await entrar(page)
	await expect(page.getByText(ANA.cliente)).toBeVisible()
	await expect(page.getByText(CARLA.cliente)).toHaveCount(0)
	expect(leituras.total).toBe(1)

	// o corretor mandou outro cliente para a fila, e a API demora a responder a releitura
	fila = [ANA, CARLA]
	demora.ms = 1_500
	await page.clock.fastForward(30_000)
	await expect.poll(() => leituras.total).toBe(2)
	// enquanto relê, a fila lida continua na tela: nada de esqueleto nem de barra do topo
	await expect(page.getByText(ANA.cliente)).toBeVisible()
	await expect(page.locator('.dwhub-estado')).toHaveCount(0)
	await expect(page.getByRole('progressbar', { name: 'Atualizando' })).toHaveCount(0)

	await expect(page.getByText(CARLA.cliente)).toBeVisible()
	// o perfil não entra na releitura
	expect(perfil.total).toBe(1)
})

test('a fila relê ao voltar para a aba', async ({ page }) => {
	servir(page, /\/equipe\/me$/, () => PERFIL)
	let fila = [ANA]
	const leituras = servir(page, /\/hub\/correspondente\/visao-geral$/, () => visaoGeral(fila))

	await entrar(page)
	await expect(page.getByText(ANA.cliente)).toBeVisible()

	fila = [ANA, CARLA]
	// passou um tempo, mas menos que o intervalo: só a volta à aba explica a releitura. Só o relógio
	// anda (`setSystemTime`), sem disparar os timers da página.
	await page.clock.setSystemTime((await page.evaluate(() => Date.now())) + 10_000)
	expect(leituras.total).toBe(1)
	await sairEVoltarAAba(page)
	await expect(page.getByText(CARLA.cliente)).toBeVisible()
	expect(leituras.total).toBe(2)
})

test('com a aba oculta o intervalo não relê', async ({ page }) => {
	servir(page, /\/equipe\/me$/, () => PERFIL)
	const leituras = servir(page, /\/hub\/correspondente\/visao-geral$/, () => visaoGeral([ANA]))

	await entrar(page)
	await expect(page.getByText(ANA.cliente)).toBeVisible()
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
		document.dispatchEvent(new Event('visibilitychange'))
	})
	await page.clock.fastForward(95_000)
	// a prova é de que nada saiu: dá tempo de uma releitura chegar à API simulada antes de contar
	await page.waitForTimeout(1_000)
	expect(leituras.total).toBe(1)
})

test('a releitura não desmonta o formulário com o texto digitado', async ({ page }) => {
	servir(page, /\/equipe\/me$/, () => PERFIL)
	servir(page, /\/hub\/correspondente\/visao-geral$/, () => visaoGeral([ANA]))
	let protocolo: string | null = null
	const leituras = servir(page, /\/hub\/correspondente\/processos\/[^/]+$/, () => processo(protocolo))

	await entrar(page)
	await page.goto(`/dwhub/financiamentos/${ANA.id}/retorno?tipo=INCONFORMIDADE`)
	const protocoloNaTela = page.getByRole('textbox', { name: 'Protocolo' })
	await expect(protocoloNaTela).toHaveValue('—')
	const descricao = page.locator('textarea')
	await descricao.fill('Falta a página 2 do contracheque')

	// o protocolo chegou por outra tela enquanto a descrição era escrita
	protocolo = '8.7654.3210'
	await page.clock.fastForward(30_000)
	await expect(protocoloNaTela).toHaveValue('8.7654.3210')
	expect(leituras.total).toBe(2)
	await expect(descricao).toHaveValue('Falta a página 2 do contracheque')
	await expect(descricao).toBeFocused()
})

const CLIENTE = '33333333-3333-4333-8333-333333333333'
const NEGOCIACAO = '44444444-4444-4444-8444-444444444444'

function clienteDoCorretor() {
	return {
		cliente: {
			id: CLIENTE,
			nome: ANA.cliente,
			cpf: '***.456.789-**',
			telefone: null,
			telefoneParaContato: null,
			desdeEm: '2026-09-01T12:00:00.000Z',
			etapa: 'FINANCIAMENTO',
		},
		contagem: { interesses: 0, documentos: 0, visitas: 0, historico: 0 },
		jornada: [],
		responsaveis: [{ papel: 'CORRESPONDENTE', nome: 'Bruno Sales' }],
		unidade: null,
		negociacaoId: NEGOCIACAO,
	}
}

function negociacaoDoCorretor() {
	const agora = new Date().toISOString()
	return {
		negociacao: {
			id: NEGOCIACAO,
			clienteId: CLIENTE,
			cliente: ANA.cliente,
			unidade: 'Bloco A · 101',
			valor: '350000.00',
			situacao: 'FINANCIAMENTO',
			iniciadaEm: agora,
		},
		etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		telefone: null,
		jornada: [],
		unidade: { empreendimento: 'Residencial Aurora', bloco: 'A', numero: '101' },
		financiamento: {
			processoId: ANA.id,
			correspondente: 'Bruno Sales',
			etapa: 'EM_ANALISE',
			parcelaEstimada: null,
			entrada: null,
			atualizadoEm: agora,
			simulacao: null,
			inconformidade: null,
		},
		pendencia: null,
		documentacaoQueFalta: [],
	}
}

/**
 * Conta quantas vezes a barra do topo entrou na página. Um `toHaveCount(0)` num instante não pega a
 * barra que acende e apaga entre duas olhadas; o observador vê cada entrada.
 */
async function contarBarrasDoTopo(
	page: Page,
): Promise<{ zerar: () => Promise<void>; total: () => Promise<number> }> {
	await page.addInitScript(() => {
		const janela = window as unknown as { barrasDoTopo: number }
		janela.barrasDoTopo = 0
		const ehBarra = (no: Node) =>
			no instanceof Element &&
			(no.matches('[role="progressbar"][aria-label="Atualizando"]') ||
				no.querySelector('[role="progressbar"][aria-label="Atualizando"]') !== null)
		new MutationObserver(mudancas => {
			for (const mudanca of mudancas)
				for (const no of mudanca.addedNodes) if (ehBarra(no)) janela.barrasDoTopo++
		}).observe(document, { childList: true, subtree: true })
	})
	return {
		zerar: () =>
			page.evaluate(() => {
				;(window as unknown as { barrasDoTopo: number }).barrasDoTopo = 0
			}),
		total: () => page.evaluate(() => (window as unknown as { barrasDoTopo: number }).barrasDoTopo),
	}
}

/**
 * Na B16 do corretor, a aba Negociação monta a mesma leitura duas vezes: o próximo passo do cliente e
 * o painel da negociação. Cada uma com o seu intervalo fazia dois GETs a cada volta e dois a cada foco.
 * E a barra do topo fica apagada para as duas: a marca de "relendo sozinha" era de quem disparou a
 * releitura, e a outra montagem acendia a barra a cada volta e a cada foco (#127).
 */
test('a mesma leitura viva montada duas vezes relê uma vez só, sem acender a barra do topo', async ({
	page,
}) => {
	servir(page, /\/equipe\/me$/, () => ({ id: 'corretor-e2e', nome: 'Paula Reis', papel: 'CORRETOR' }))
	await page.route(/\/hub\/corretor\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	servir(page, new RegExp(`/hub/admin/clientes/${CLIENTE}$`), clienteDoCorretor)
	const demora = { ms: 0 }
	const leituras = servir(
		page,
		new RegExp(`/hub/corretor/negociacoes/${NEGOCIACAO}$`),
		negociacaoDoCorretor,
		demora,
	)
	const barras = await contarBarrasDoTopo(page)

	await entrar(page)
	await page.goto(`/dwhub/clientes/${CLIENTE}`)
	// o corretor lê o resumo um pouco antes de abrir a aba: os dois intervalos nascem defasados
	await page.clock.fastForward(10_000)
	await page.getByRole('button', { name: 'Ver negociação' }).click()
	await expect(page.getByRole('region', { name: 'Etapa comercial' })).toBeVisible()
	const antes = leituras.total
	// daqui em diante só relê sozinha, e a API demora um pouco: tempo de a barra aparecer, se acender
	demora.ms = 150
	await barras.zerar()

	// duas voltas do intervalo: uma releitura por volta, não uma por quem montou a leitura
	for (const volta of [1, 2]) {
		// de 5 em 5 s, com a resposta chegando entre um passo e outro, como no relógio de verdade
		for (let passo = 0; passo < 6; passo++) {
			await page.clock.fastForward(5_000)
			await page.waitForTimeout(300)
		}
		expect({ volta, releituras: leituras.total - antes }).toEqual({ volta, releituras: volta })
	}

	// e a volta à aba também relê uma vez só
	await page.clock.setSystemTime((await page.evaluate(() => Date.now())) + 10_000)
	await sairEVoltarAAba(page)
	await page.waitForTimeout(1_000)
	expect(leituras.total - antes).toBe(3)
	expect(await barras.total()).toBe(0)
})
