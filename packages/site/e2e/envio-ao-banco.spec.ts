import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * C02 · Registrar envio ao banco (task 11 do backlog, agente A2 da supertask de 29/09): o diálogo que
 * substituiu os dois `window.prompt`. Valida protocolo e data antes de chamar a API, mostra o erro
 * dela sem fechar e, salvo, relê o processo e fecha com o aviso de sucesso.
 *
 * `packages/api` não roda neste ambiente: a API falsa guarda o envio que o `POST` recebeu e devolve o
 * processo em "Documentação enviada" na leitura seguinte, como `RegistrarEnvioACaixa` e
 * `ProcessoDoCorrespondente` fariam. As regras do lado da API estão em `FinanciamentoUsecases.test.ts`.
 */

const API = 'http://localhost:3101'
const PROCESSO = '00000000-0000-4000-8000-00000000c002'
const CORRESPONDENTE = { id: 'corresp-e2e', nome: 'Bruno Sales', papel: 'CORRESPONDENTE' }

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const hoje = () =>
	new Intl.DateTimeFormat('pt-BR', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: 'America/Fortaleza',
	}).format(new Date())

/** O que `GET /hub/correspondente/processos/:id` devolve, antes e depois do envio. */
/** Os nomes que a API manda em `bancoNome` (task 33). */
const NOME: Record<string, string> = { CAIXA: 'Caixa Econômica Federal', BANCO_DO_BRASIL: 'Banco do Brasil' }

/** `apiDeAntes`: a leitura da API sem a task 33, sem as chaves `banco` e `bancoNome` (review da #245). */
function leitura(envio: { protocolo: string; enviadoEm: string; banco?: string } | null, apiDeAntes = false) {
	const etapa = envio ? 'DOCUMENTACAO_ENVIADA' : 'AGUARDANDO_ASSINATURA'
	const ordem = [
		'DOCUMENTOS_RECEBIDOS',
		'SIMULACAO',
		'AGUARDANDO_ASSINATURA',
		'DOCUMENTACAO_ENVIADA',
		'EM_ANALISE',
		'CONFORME',
	]
	const atual = ordem.indexOf(etapa)
	return {
		processo: {
			id: PROCESSO,
			cliente: 'Ana Paula Santos',
			protocolo: envio?.protocolo ?? null,
			etapa,
			naEtapaDesdeEm: '2026-09-27T15:00:00.000Z',
			unidade: 'Reserva do Vale · T2 · 704',
			corretor: 'Marina Souza',
		},
		contagem: { documentos: 0, simulacoes: 0, retornos: 0 },
		etapas: ordem.map((e, i) => ({
			etapa: e,
			estado: i < atual ? 'feito' : i === atual ? 'atual' : 'futuro',
			em: i <= atual ? '2026-09-27T15:00:00.000Z' : null,
		})),
		complemento: {
			documentos: { quantidade: 7, ultimoAnexadoPor: 'Marina Souza' },
			simulacao: null,
			envio: apiDeAntes
				? { protocolo: envio?.protocolo ?? null, enviadoEm: envio?.enviadoEm ?? null }
				: {
						protocolo: envio?.protocolo ?? null,
						enviadoEm: envio?.enviadoEm ?? null,
						banco: envio?.banco ?? null,
						bancoNome: envio?.banco ? (NOME[envio.banco] ?? envio.banco) : null,
					},
			analise: { desdeEm: null, ultimoRetornoEm: null },
		},
		acoes: envio ? ['AVANCAR_ETAPA'] : ['REGISTRAR_ENVIO'],
		limiteDeArquivoMb: 10,
		simulacoes: [],
		retornos: [],
		documentos: [],
	}
}

async function montarApi(page: Page) {
	const estado = {
		envio: null as { protocolo: string; enviadoEm: string; banco?: string } | null,
		posts: [] as { protocolo: string; enviadoEm: string; banco?: string }[],
		/** O código com que o próximo `POST` recusa; `null` aceita. */
		recusarCom: null as string | null,
		/** O envio que outra aba já registrou quando o `POST` recusa: a leitura seguinte o mostra. */
		registradoPorOutro: null as { protocolo: string; enviadoEm: string } | null,
		/** Segura a resposta do `POST`, para o duplo clique cair enquanto a API trabalha. */
		atrasoMs: 0,
		leituras: 0,
		/** A API no ar ainda é a de antes da task 33 (o site sobe antes dela). */
		apiDeAntes: false,
	}
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname

		if (caminho === '/equipe/me') return responder(route, 200, CORRESPONDENTE)
		if (caminho === `/hub/correspondente/processos/${PROCESSO}`) {
			estado.leituras++
			return responder(route, 200, leitura(estado.envio, estado.apiDeAntes))
		}
		if (caminho === `/processos-caixa/${PROCESSO}/envio` && req.method() === 'POST') {
			const corpo = JSON.parse(req.postData() as string)
			estado.posts.push(corpo)
			if (estado.atrasoMs) await new Promise(r => setTimeout(r, estado.atrasoMs))
			if (estado.recusarCom) {
				if (estado.registradoPorOutro) estado.envio = estado.registradoPorOutro
				return responder(route, 409, { error: estado.recusarCom })
			}
			estado.envio = corpo
			return responder(route, 200, { etapa: 'DOCUMENTACAO_ENVIADA' })
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	return estado
}

async function entrarNaC02(page: Page, apiDeAntes = false) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const api = await montarApi(page)
	api.apiDeAntes = apiDeAntes
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('bruno.sales@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto(`/dwhub/financiamentos/${PROCESSO}`)
	await expect(page.getByRole('button', { name: 'Registrar envio externo' })).toBeVisible()
	return api
}

test.describe('C02 · Registrar envio ao banco', () => {
	test('abre o diálogo com a data de hoje, registra, relê e fecha com o aviso', async ({ page }) => {
		let prompts = 0
		page.on('dialog', d => {
			prompts++
			void d.dismiss()
		})
		const api = await entrarNaC02(page)

		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await expect(dialogo.getByLabel('Data do envio')).toHaveValue(hoje())
		// a ajuda diz a regra do `corpoDoEnvio`: qualquer dia passado vale, não só ontem
		await expect(dialogo.getByText('Hoje ou qualquer dia antes; nunca depois de hoje')).toBeVisible()
		// task 33: o banco vem com a Caixa escolhida, e a troca vai no corpo
		await expect(dialogo.getByLabel('Banco')).toHaveValue('CAIXA')
		await dialogo.getByLabel('Banco').selectOption({ label: 'Banco do Brasil' })
		await dialogo.getByLabel('Protocolo').fill('  2026-0841 ')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()

		await expect(dialogo).toBeHidden()
		await expect(page.getByRole('status')).toContainText('Envio registrado com o protocolo 2026-0841.')
		expect(api.posts).toHaveLength(1)
		expect(api.posts[0]?.protocolo).toBe('2026-0841')
		expect(api.posts[0]?.banco).toBe('BANCO_DO_BRASIL')
		expect(Number.isNaN(Date.parse(api.posts[0]?.enviadoEm as string))).toBe(false)
		// relido: a etapa andou e a linha do tempo mostra o banco e o protocolo
		await expect(page.getByText(/^\d{2}\/\d{2} · Banco do Brasil · protocolo 2026-0841$/)).toBeVisible()
		await expect(page.getByRole('button', { name: 'Registrar envio externo' })).toHaveCount(0)
		expect(prompts).toBe(0)
	})

	/**
	 * Review da #245: o site sobe no merge e a API com a 0070 só depois. A API de antes descarta o `banco`,
	 * e o backfill marcaria como Caixa um envio feito ao Banco do Brasil. Sem a chave `banco` na leitura,
	 * o diálogo fica como era: sem o campo e sem `banco` no corpo.
	 */
	test('com a API de antes no ar, o diálogo não oferece o banco e o corpo vai sem ele', async ({ page }) => {
		const api = await entrarNaC02(page, true)
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await expect(dialogo.getByLabel('Protocolo')).toBeVisible()
		await expect(dialogo.getByLabel('Banco')).toHaveCount(0)
		await dialogo.getByLabel('Protocolo').fill('2026-0841')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()

		await expect(dialogo).toBeHidden()
		expect(api.posts).toHaveLength(1)
		expect('banco' in (api.posts[0] as object)).toBe(false)
		await expect(page.getByText(/^\d{2}\/\d{2} · protocolo 2026-0841$/)).toBeVisible()
	})

	test('valida no diálogo antes de chamar a API: sem protocolo e data no futuro', async ({ page }) => {
		const api = await entrarNaC02(page)
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })

		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()
		await expect(dialogo.getByText('Escreva o protocolo que o banco deu ao envio.')).toBeVisible()

		await dialogo.getByLabel('Protocolo').fill('2026-0841')
		const data = dialogo.getByLabel('Data do envio')
		await data.fill('')
		// a máscara põe as barras: só dígitos
		await data.pressSequentially('01012099')
		await expect(data).toHaveValue('01/01/2099')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()
		await expect(dialogo.getByText('A data do envio não pode ser depois de hoje.')).toBeVisible()

		await data.fill('31/02/2026')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()
		await expect(dialogo.getByText('Data inválida. Use dd/mm/aaaa.')).toBeVisible()

		expect(api.posts).toHaveLength(0)
	})

	test('protocolo já usado: a mensagem fica no diálogo, que não fecha, e a correção passa', async ({
		page,
	}) => {
		const api = await entrarNaC02(page)
		api.recusarCom = 'PROTOCOLO_JA_USADO'
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await dialogo.getByLabel('Protocolo').fill('2026-0841')
		await dialogo.getByLabel('Data do envio').fill('25/09/2026')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()

		await expect(
			dialogo.getByText(
				'Esse protocolo já está registrado em outro processo. Confira o número que o banco deu.',
			),
		).toBeVisible()
		await expect(dialogo.getByLabel('Protocolo')).toHaveValue('2026-0841')
		expect(api.posts).toEqual([
			{ protocolo: '2026-0841', enviadoEm: '2026-09-25T15:00:00.000Z', banco: 'CAIXA' },
		])

		// corrigir o campo limpa o erro; o segundo envio passa
		api.recusarCom = null
		await dialogo.getByLabel('Protocolo').fill('2026-0842')
		await expect(dialogo.getByRole('alert')).toHaveCount(0)
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()
		await expect(dialogo).toBeHidden()
		expect(api.posts).toHaveLength(2)
	})

	test('duplo clique em Registrar envio chama a API uma vez só', async ({ page }) => {
		const api = await entrarNaC02(page)
		api.atrasoMs = 800
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await dialogo.getByLabel('Protocolo').fill('2026-0841')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).dblclick()
		// enquanto salva, o diálogo não fecha pelo Esc
		await page.keyboard.press('Escape')
		await expect(dialogo).toBeVisible()
		await expect(dialogo).toBeHidden()
		expect(api.posts).toHaveLength(1)
	})

	test('processo que mudou de etapa: mensagem própria, sem fechar', async ({ page }) => {
		const api = await entrarNaC02(page)
		api.recusarCom = 'TRANSICAO_DE_PROCESSO_INVALIDA'
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await dialogo.getByLabel('Protocolo').fill('2026-0841')
		const antes = api.leituras
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()
		await expect(dialogo.getByText(/O processo mudou de etapa enquanto isso/)).toBeVisible()
		await expect(dialogo).toBeVisible()
		// a tela relê por trás do diálogo
		await expect.poll(() => api.leituras).toBeGreaterThan(antes)
	})

	test('processo que já não aceita o envio: o diálogo fecha e a mensagem fica sobre a tela relida', async ({
		page,
	}) => {
		const api = await entrarNaC02(page)
		// o envio já foi registrado em outra aba: a API recusa e a leitura seguinte já está adiante
		api.recusarCom = 'TRANSICAO_DE_PROCESSO_INVALIDA'
		api.registradoPorOutro = { protocolo: '2026-0799', enviadoEm: '2026-09-28T15:00:00.000Z' }
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await dialogo.getByLabel('Protocolo').fill('2026-0841')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()

		// "confira a tela" com um diálogo modal por cima não dá para seguir, e o botão dele só falharia de novo
		await expect(page.getByText(/^\d{2}\/\d{2} · protocolo 2026-0799$/)).toBeVisible()
		await expect(dialogo).toBeHidden()
		await expect(
			page.getByRole('alert').filter({ hasText: 'O processo mudou de etapa enquanto isso' }),
		).toBeVisible()
		expect(api.posts).toHaveLength(1)
	})
	test('protocolo de 200 caracteres colado com espaços nas pontas vai inteiro', async ({ page }) => {
		// review da #129: o `maxLength` nativo cortava antes do trim
		const api = await entrarNaC02(page)
		const longo = `${'7'.repeat(199)}8`
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await dialogo.getByLabel('Protocolo').fill(`   ${longo}  `)
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()

		await expect(dialogo).toBeHidden()
		expect(api.posts[0]?.protocolo).toBe(longo)
	})

	test('mexer num campo não apaga o erro do outro', async ({ page }) => {
		// review da #129: toda edição limpava o erro, mesmo o do outro campo
		const api = await entrarNaC02(page)
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await dialogo.getByLabel('Data do envio').fill('01/01/2099')
		await dialogo.getByLabel('Protocolo').fill('2026-0841')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()
		const erroDaData = dialogo.getByText('A data do envio não pode ser depois de hoje.')
		await expect(erroDaData).toBeVisible()

		await dialogo.getByLabel('Protocolo').fill('2026-0842')
		await expect(erroDaData).toBeVisible()
		await dialogo.getByLabel('Data do envio').fill('25/09/2026')
		await expect(erroDaData).toHaveCount(0)
		expect(api.posts).toHaveLength(0)
	})

	test('enquanto salva, os campos não aceitam edição', async ({ page }) => {
		// review da #129: o erro da API aparecia ao lado de um valor que não foi o enviado
		const api = await entrarNaC02(page)
		api.atrasoMs = 800
		api.recusarCom = 'PROTOCOLO_JA_USADO'
		await page.getByRole('button', { name: 'Registrar envio externo' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await dialogo.getByLabel('Protocolo').fill('2026-0841')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()

		await expect(dialogo.getByLabel('Protocolo')).not.toBeEditable()
		await expect(dialogo.getByLabel('Data do envio')).not.toBeEditable()
		await expect(dialogo.getByText(/Esse protocolo já está registrado/)).toBeVisible()
		await expect(dialogo.getByLabel('Protocolo')).toBeEditable()
		await expect(dialogo.getByLabel('Protocolo')).toHaveValue('2026-0841')
	})

	for (const [codigo, mensagem] of [
		['NEGOCIACAO_ENCERRADA', 'A negociação deste processo foi encerrada'],
		['PROCESSO_NAO_ENCONTRADO', 'Este processo não está mais com você'],
	]) {
		test(`${codigo}: o diálogo fecha mesmo com a ação ainda na leitura, e o erro fica na tela`, async ({
			page,
		}) => {
			// review da #129: a ação continua nas `acoes` e o diálogo ficava com um botão que só repetia a falha
			const api = await entrarNaC02(page)
			api.recusarCom = codigo
			await page.getByRole('button', { name: 'Registrar envio externo' }).click()
			const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
			await dialogo.getByLabel('Protocolo').fill('2026-0841')
			await dialogo.getByRole('button', { name: 'Registrar envio' }).click()

			await expect(dialogo).toBeHidden()
			await expect(page.getByRole('alert').filter({ hasText: mensagem })).toBeVisible()
			expect(api.posts).toHaveLength(1)
		})
	}
})
