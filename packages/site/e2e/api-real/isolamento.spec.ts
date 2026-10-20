import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type APIRequestContext, type Browser, expect, type Page, request, test } from '@playwright/test'
import { CORRESPONDENTE, CORRETOR, SENHA } from '../percurso/comum'

/**
 * Isolamento entre usuários (task 102.3; nasceu na lapada 2 da auditoria, 18/10). Roda depois do `percurso-da-reuniao.spec.ts` (a Ana Paula Percurso tem venda
 * entregue com o Marcos e processo com a Rita). Os donos abrem as telas e anotam os ids; depois quem não é dono
 * tenta abrir a mesma coisa, pela tela e direto pela API, com o token da própria sessão:
 * - Bruno, outro corretor, sem carteira;
 * - Carla, outra correspondente, que não está no processo;
 * - Fátima, do financeiro, que não opera carteira nem documento;
 * - ninguém (sem token).
 * Esperado: 404 (fora do escopo responde como se não existisse) ou 401/403; nunca 2xx, e o nome da cliente
 * nunca aparece na tela. O resultado inteiro vai para `AUDITORIA_SAIDA/isolamento.json`.
 */

const API = 'http://localhost:3401'
const SAIDA = process.env.AUDITORIA_SAIDA ?? join(__dirname, '..', '..', 'test-results', 'auditoria')
const CLIENTE = 'Ana Paula Percurso'
const BRUNO = 'bruno.lapada@dwaprova.dev'
const CARLA = 'carla.lapada@dwaprova.dev'
const FATIMA = 'financeiro.auditoria@dwaprova.dev'

test.describe.configure({ mode: 'serial' })

type Linha = { quem: string; via: 'API' | 'tela'; alvo: string; status: number | string; ok: boolean }
const linhas: Linha[] = []
const ids = { cliente: '', negociacao: '', processo: '', documentos: [] as string[] }

async function entrar(browser: Browser, email: string): Promise<Page> {
	const page = await (await browser.newContext()).newPage()
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill(email)
	await page.getByLabel('Senha').fill(SENHA)
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await page.waitForURL(u => !u.pathname.startsWith('/dwhub/login'), { timeout: 30_000 })
	return page
}

async function token(page: Page): Promise<string> {
	return page.evaluate(() => {
		for (let i = 0; i < localStorage.length; i++) {
			const chave = localStorage.key(i) ?? ''
			if (chave.endsWith('-auth-token'))
				return JSON.parse(localStorage.getItem(chave) ?? '{}').access_token ?? ''
		}
		return ''
	})
}

const uuidDe = (url: string, depois: string) => new RegExp(`${depois}/([0-9a-f-]{36})`).exec(url)?.[1] ?? ''

test('os donos anotam os ids da venda do percurso', async ({ browser }) => {
	const marcos = await entrar(browser, CORRETOR.email)
	await marcos.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
	await marcos.getByRole('link', { name: CLIENTE, exact: true }).first().click()
	await expect(marcos).toHaveURL(/\/dwhub\/clientes\/[0-9a-f-]{36}/)
	ids.cliente = uuidDe(marcos.url(), 'clientes')
	// "Ver negociação" abre a aba dentro da B16; o id da negociação vem da leitura do cliente, com a sessão do dono
	const leitura = await (await request.newContext()).get(`${API}/hub/admin/clientes/${ids.cliente}`, {
		headers: { Authorization: `Bearer ${await token(marcos)}` },
	})
	expect(leitura.status()).toBe(200)
	/** Todos os uuids sob chaves que casam com `nome` (o `id` herda a chave do objeto em que está). */
	const achar = (v: unknown, nome: RegExp, chave = '', achados: string[] = []): string[] => {
		if (typeof v === 'string' && nome.test(chave) && /^[0-9a-f-]{36}$/.test(v)) achados.push(v)
		else if (v && typeof v === 'object')
			for (const [k, filho] of Object.entries(v))
				achar(filho, nome, /^id$/i.test(k) || /^\d+$/.test(k) ? chave : k, achados)
		return achados
	}
	const doCliente = await leitura.json()
	ids.negociacao = achar(doCliente, /negociac/i)[0] ?? ''
	const daNegociacao = await (await request.newContext()).get(
		`${API}/hub/corretor/negociacoes/${ids.negociacao}`,
		{
			headers: { Authorization: `Bearer ${await token(marcos)}` },
		},
	)
	expect(daNegociacao.status()).toBe(200)
	ids.processo = achar(await daNegociacao.json(), /processo/i)[0] ?? ''
	const documentos = await (await request.newContext()).get(`${API}/clientes/${ids.cliente}/documentos`, {
		headers: { Authorization: `Bearer ${await token(marcos)}` },
	})
	expect(documentos.status()).toBe(200)
	ids.documentos = [...new Set(achar(await documentos.json(), /documento/i))]
	// (a Rita não acha a Ana em Financiamentos: processo em conformidade sai da A07, achado H6 da auditoria)
	void CORRESPONDENTE

	expect(ids.cliente).not.toBe('')
	expect(ids.negociacao).not.toBe('')
	expect(ids.processo).not.toBe('')
	expect(ids.documentos.length).toBeGreaterThan(0)
})

/** As leituras e escritas que só o dono (e o Gerente) alcançam. */
function alvos() {
	const doc = ids.documentos[0]
	return [
		{ metodo: 'GET', caminho: `/clientes/${ids.cliente}` },
		{ metodo: 'GET', caminho: `/hub/admin/clientes/${ids.cliente}` },
		{ metodo: 'GET', caminho: `/hub/admin/clientes/${ids.cliente}/interesses` },
		{ metodo: 'GET', caminho: `/clientes/${ids.cliente}/documentos` },
		{ metodo: 'GET', caminho: `/negociacoes/${ids.negociacao}` },
		{ metodo: 'GET', caminho: `/hub/admin/negociacoes/${ids.negociacao}/historico` },
		{ metodo: 'GET', caminho: `/negociacoes/${ids.negociacao}/financeiro` },
		{ metodo: 'GET', caminho: `/processos-caixa/${ids.processo}` },
		{ metodo: 'GET', caminho: `/documentos/${doc}` },
		{ metodo: 'GET', caminho: `/documentos/${doc}/arquivo` },
		// uma finalidade válida (`FinalidadeDownload`): com uma inválida, o 400 da validação vinha antes do alcance
		{ metodo: 'POST', caminho: `/documentos/${doc}/download`, corpo: { finalidade: 'ENVIAR_CAIXA' } },
		{ metodo: 'POST', caminho: `/documentos/${doc}/aprovar`, corpo: {} },
		{
			metodo: 'PATCH',
			caminho: `/negociacoes/${ids.negociacao}/etapa`,
			corpo: { etapa: 'CONTRATO_ASSINADO' },
		},
	]
}

/** `liberado`: rotas que o papel alcança de propósito (o financeiro lê o painel financeiro de toda venda). */
async function tentarPelaApi(
	quem: string,
	api: APIRequestContext,
	autorizacao: string,
	liberado: RegExp[] = [],
) {
	for (const a of alvos()) {
		if (liberado.some(r => r.test(a.caminho))) continue
		const r = await api.fetch(`${API}${a.caminho}`, {
			method: a.metodo,
			headers: autorizacao ? { Authorization: `Bearer ${autorizacao}` } : {},
			data: a.corpo,
		})
		const status = r.status()
		// Na leitura, 2xx é vazamento. Na escrita, só vale a recusa de quem não alcança (401 sem sessão, 403 do papel,
		// 404 do alcance): o documento já aprovado e a negociação entregue recusariam com 409 qualquer um, e um 409
		// passaria mesmo sem a checagem de alcance (review da task 102).
		const negado = a.metodo === 'GET' ? status < 200 || status >= 300 : [401, 403, 404].includes(status)
		linhas.push({ quem, via: 'API', alvo: `${a.metodo} ${a.caminho}`, status, ok: negado })
	}
}

async function tentarPelaTela(quem: string, page: Page, caminhos: string[]) {
	for (const caminho of caminhos) {
		await page.goto(caminho)
		await page.waitForLoadState('networkidle').catch(() => {})
		await page.waitForTimeout(800)
		const aparece = await page.getByText(CLIENTE).count()
		linhas.push({
			quem,
			via: 'tela',
			alvo: caminho,
			status: aparece ? 'mostrou a cliente' : 'não mostrou',
			ok: aparece === 0,
		})
	}
}

test('Bruno, outro corretor, não alcança a cliente do Marcos', async ({ browser }) => {
	const bruno = await entrar(browser, BRUNO)
	const api = await request.newContext()
	await tentarPelaApi('Bruno (corretor)', api, await token(bruno))
	await tentarPelaTela('Bruno (corretor)', bruno, [
		`/dwhub/clientes/${ids.cliente}`,
		`/dwhub/clientes/${ids.cliente}/documentos`,
		`/dwhub/negociacoes/${ids.negociacao}`,
		'/dwhub/clientes',
	])
})

test('Carla, outra correspondente, não alcança o processo da Rita', async ({ browser }) => {
	const carla = await entrar(browser, CARLA)
	const api = await request.newContext()
	await tentarPelaApi('Carla (correspondente)', api, await token(carla))
	await tentarPelaTela('Carla (correspondente)', carla, [
		`/dwhub/financiamentos/${ids.processo}`,
		`/dwhub/documentos/${ids.documentos[0]}`,
		'/dwhub/financiamentos',
		'/dwhub/clientes',
	])
})

test('Fátima, do financeiro, não alcança carteira nem documento', async ({ browser }) => {
	const fatima = await entrar(browser, FATIMA)
	const api = await request.newContext()
	await tentarPelaApi('Fátima (financeiro)', api, await token(fatima), [/\/financeiro$/])
	await tentarPelaTela('Fátima (financeiro)', fatima, [
		`/dwhub/clientes/${ids.cliente}`,
		`/dwhub/documentos/${ids.documentos[0]}`,
	])
})

test('sem sessão, nada responde', async () => {
	const api = await request.newContext()
	await tentarPelaApi('sem sessão', api, '')
})

test.afterAll(() => {
	mkdirSync(SAIDA, { recursive: true })
	writeFileSync(join(SAIDA, 'isolamento.json'), JSON.stringify({ ids, linhas }, null, 2))
	const vazou = linhas.filter(l => !l.ok)
	expect(vazou, `vazamentos: ${JSON.stringify(vazou, null, 2)}`).toEqual([])
})
