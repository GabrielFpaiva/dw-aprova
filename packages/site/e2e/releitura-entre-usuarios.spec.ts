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
