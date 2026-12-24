import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 130.7 · A folha "Lead novo para você" da B02 a 390 px: o que ela mostra, o aviso que abre o lead certo, o fim do
 * prazo, os dois toques no Aceitar e o fechar sem responder. `packages/api` não roda aqui: a API é falsa (`page.route`).
 */

const API = 'http://localhost:3101'
const JULIANA = '11111111-1111-4111-8111-111111111111'
const CARLA = '22222222-2222-4222-8222-222222222222'

test.use({ viewport: { width: 390, height: 844 } })

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const daquiA = (ms: number) => new Date(Date.now() + ms).toISOString()

const envio = (dados: { envioId: string; leadId: string; cliente: string; expiraEm: string }) => ({
	origem: null,
	enviadoPor: 'Gabriel Paiva',
	procura: null,
	anuncio: null,
	...dados,
})

const daJuliana = (ms: number) => ({
	...envio({ envioId: 'e1', leadId: JULIANA, cliente: 'Juliana Prado', expiraEm: daquiA(ms) }),
	procura: '2 quartos em Mangabeira',
	anuncio: 'Use seu FGTS na entrada',
})
const daCarla = (ms: number) =>
	envio({ envioId: 'e2', leadId: CARLA, cliente: 'Carla da Captura', expiraEm: daquiA(ms) })

const naFila = (id: string, cliente: string) => ({
	id,
	clienteId: null,
	cliente,
	cpf: '',
	telefone: '83999998888',
	motivoDoBloqueio: null,
	esperandoDesdeEm: daquiA(-60_000),
	estado: 'NOVO',
	podeLiberar: false,
	proximoContato: 'CONTATO_PENDENTE',
	origem: null,
	observacao: null,
})

/** A leitura da B02 (com a aba e o `lead`, como a API); os envios e os leads são os da vez, para o teste mudá-los no meio. */
async function abrirAB02(
	page: Page,
	lida: { enviados: object[]; leads?: ReturnType<typeof naFila>[] },
	caminho = '/dwhub/leads',
) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, { id: 'e2e', nome: 'Marina Souza', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route => {
		const pedido = new URL(route.request().url()).searchParams
		const [estado, lead] = [pedido.get('estado'), pedido.get('lead')]
		return json(route, {
			agora: new Date().toISOString(),
			contagem: {
				TODOS: lida.leads?.length ?? 0,
				NOVO: lida.leads?.length ?? 0,
				CONTATO_PENDENTE: 0,
				CONTATO_REALIZADO: 0,
				EM_AVALIACAO: 0,
				RECUPERADO: 0,
				SEM_POSSIBILIDADE: 0,
			},
			leads: (lida.leads ?? []).filter(l => (!estado || l.estado === estado) && (!lead || l.id === lead)),
			enviados: lida.enviados,
		})
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marina@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto(caminho)
}

const folha = (page: Page) => page.getByRole('dialog', { name: 'Lead novo para você' })
const painel = (page: Page) => page.getByRole('region', { name: 'Enviados para você' })

test('o lead que chega sobe na folha; dois toques no Aceitar valem um, e ele entra na fila', async ({
	page,
}) => {
	const lida: { enviados: object[]; leads: ReturnType<typeof naFila>[] } = {
		enviados: [daJuliana(192_000)],
		leads: [],
	}
	await abrirAB02(page, lida)
	let aceites = 0
	await page.route(`${API}/leads/envios/e1/aceite`, async route => {
		aceites++
		await new Promise(pronto => setTimeout(pronto, 400))
		lida.enviados = []
		lida.leads = [naFila(JULIANA, 'Juliana Prado')]
		await json(route, { leadId: JULIANA, clienteId: null })
	})

	await expect(folha(page)).toContainText('Juliana Prado')
	await expect(folha(page)).toContainText('2 quartos em Mangabeira')
	await expect(folha(page)).toContainText('Use seu FGTS na entrada')
	await expect(folha(page).getByRole('timer')).toHaveText(/^[23]:[0-5]\d para aceitar$/)

	const aceitar = folha(page).getByRole('button', { name: 'Aceitar' })
	await expect(aceitar).toBeEnabled()
	// no mesmo tick, antes de a tela redesenhar
	await aceitar.evaluate((botao: HTMLButtonElement) => {
		botao.click()
		botao.click()
	})
	await expect(aceitar).toHaveAttribute('aria-busy', 'true')
	// em voo, o Esc não fecha
	await page.keyboard.press('Escape')
	await expect(folha(page)).toBeVisible()

	await expect(page.getByRole('status').filter({ hasText: 'Lead aceito' })).toBeVisible()
	await expect(folha(page)).toHaveCount(0)
	await expect(page.locator('.dwhub-tabela-linha').first()).toContainText('Juliana Prado')
	expect(aceites).toBe(1)
})

test('o tempo acaba com a folha aberta: ela fecha e diz que o lead saiu da lista', async ({ page }) => {
	const lida = { enviados: [] as object[] }
	await abrirAB02(page, lida)
	await expect(page.getByText('Nenhum lead na sua fila.')).toBeVisible()
	// chega na releitura sozinha, a 7 s do fim
	lida.enviados = [daJuliana(12_000)]

	await expect(folha(page)).toBeVisible({ timeout: 10_000 })
	await expect(folha(page)).toHaveCount(0, { timeout: 15_000 })
	await expect(
		page.getByRole('alert').filter({ hasText: 'acabou, e o lead saiu da sua lista' }),
	).toBeVisible()
})

test('o toque no aviso abre o lead dele, mesmo com outro que expira antes; depois vem o outro', async ({
	page,
}) => {
	await abrirAB02(page, { enviados: [daJuliana(120_000), daCarla(240_000)] }, `/dwhub/leads?lead=${CARLA}`)

	await expect(folha(page)).toContainText('Carla da Captura')
	// o aviso atendido sai da URL, para o mesmo toque valer de novo
	await expect(page).toHaveURL(/\/dwhub\/leads$/)
	await folha(page).getByRole('button', { name: 'Fechar sem responder' }).click()
	await expect(folha(page)).toContainText('Juliana Prado')
})

test('o aviso de um envio que acabou diz isso, sem abrir folha', async ({ page }) => {
	await abrirAB02(page, { enviados: [] }, `/dwhub/leads?lead=${CARLA}`)

	await expect(page.getByText('Este envio não está mais aberto.')).toBeVisible()
	await expect(folha(page)).toHaveCount(0)
	await expect(page).toHaveURL(/\/dwhub\/leads$/)
})

test('dois envios: primeiro o que expira antes; o toque fora fecha sem recusar, e o painel fica', async ({
	page,
}) => {
	const respostas: string[] = []
	page.on('request', pedido => {
		if (pedido.method() === 'POST' && pedido.url().includes('/leads/envios/')) respostas.push(pedido.url())
	})
	await abrirAB02(page, { enviados: [daCarla(240_000), daJuliana(120_000)] })

	await expect(folha(page)).toContainText('Juliana Prado')
	// a splash da abertura ainda pode estar por cima, e no primeiro segundo a folha não responde ao toque
	await expect(page.locator('.dwhub-splash')).toHaveCount(0)
	await expect(folha(page).getByRole('button', { name: 'Aceitar' })).toBeEnabled()
	await page.mouse.click(195, 60)
	await expect(folha(page)).toContainText('Carla da Captura')
	await page.keyboard.press('Escape')
	await expect(folha(page)).toHaveCount(0)

	await expect(painel(page)).toContainText('Juliana Prado')
	await expect(painel(page)).toContainText('Carla da Captura')
	// a releitura de 5 s não a traz de volta
	await page.waitForResponse(/\/hub\/corretor\/leads(\?.*)?$/)
	await expect(folha(page)).toHaveCount(0)
	expect(respostas).toEqual([])
})

test('a resposta que não chega à API deixa a folha aberta com o erro, e tentar de novo vale', async ({
	page,
}) => {
	const lida: { enviados: object[]; leads: ReturnType<typeof naFila>[] } = {
		enviados: [daJuliana(200_000)],
		leads: [],
	}
	await abrirAB02(page, lida)
	let vez = 0
	await page.route(`${API}/leads/envios/e1/recusa`, route => {
		vez++
		if (vez === 1) return json(route, { error: 'ERRO_INTERNO' }, 500)
		lida.enviados = []
		return json(route, {})
	})

	const recusar = folha(page).getByRole('button', { name: 'Recusar' })
	await recusar.click()
	await expect(folha(page).getByRole('alert')).toContainText('Tente de novo')
	await expect(page.getByRole('alert').filter({ hasText: 'Tente de novo' })).toHaveCount(1)
	await recusar.click()
	await expect(page.getByRole('status').filter({ hasText: 'Lead recusado' })).toBeVisible()
	await expect(folha(page)).toHaveCount(0)
})

test('no desktop a folha não sobe: o painel de sempre', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await abrirAB02(page, { enviados: [daJuliana(200_000)] }, `/dwhub/leads?lead=${JULIANA}`)

	await expect(painel(page)).toContainText('Juliana Prado')
	await expect(page).toHaveURL(/\/dwhub\/leads$/)
	await expect(folha(page)).toHaveCount(0)
})

/** A resposta perdida: a API gravou o aceite, e a tela não soube. A aba à vista não mostra o lead novo. */
test('o tempo acaba, mas o lead já é dele: diz que está na fila, e não que saiu da lista', async ({
	page,
}) => {
	const lida: { enviados: object[]; leads: ReturnType<typeof naFila>[] } = { enviados: [], leads: [] }
	await abrirAB02(page, lida, '/dwhub/leads?estado=CONTATO_PENDENTE')
	await expect(page.getByText('Nenhum lead em "Contato pendente".')).toBeVisible()
	lida.enviados = [daJuliana(12_000)]
	await expect(folha(page)).toBeVisible({ timeout: 10_000 })
	lida.leads = [naFila(JULIANA, 'Juliana Prado')]

	await expect(page.getByRole('status').filter({ hasText: 'Este lead já está na sua fila.' })).toBeVisible({
		timeout: 12_000,
	})
	await expect(page.getByText('saiu da sua lista.')).toHaveCount(0)
	await expect(folha(page)).toHaveCount(0)
})

test('com o menu aberto a folha espera, e sobe quando ele fecha', async ({ page }) => {
	const lida = { enviados: [] as object[] }
	await abrirAB02(page, lida)
	await expect(page.getByText('Nenhum lead na sua fila.')).toBeVisible()
	await page.locator('.dwhub-navbar-gaveta').click()
	await expect(page.locator('.dwhub-navbar[data-gaveta-aberta]')).toBeVisible()
	lida.enviados = [daJuliana(120_000)]
	await expect(page.getByText('Enviado por Gabriel Paiva')).toBeAttached({ timeout: 10_000 })
	await expect(folha(page)).toHaveCount(0)

	await page.keyboard.press('Escape')
	await expect(folha(page)).toBeVisible()
	await expect(folha(page)).toBeFocused()
})

test('a folha fechada não sobe de novo ao sair da tela e voltar', async ({ page }) => {
	await abrirAB02(page, { enviados: [daJuliana(200_000)] })
	await folha(page).getByRole('button', { name: 'Fechar sem responder' }).click()
	await page.getByText('Follow-up mensal').click()
	await expect(page).toHaveURL(/follow-ups/)
	await page.goBack()
	await expect(painel(page)).toContainText('Juliana Prado')
	await page.waitForTimeout(1_500)
	await expect(folha(page)).toHaveCount(0)
})

/** Review da #442: a folha do segundo sobe com os botões no mesmo ponto, e o segundo toque era dele. */
for (const [rotulo, acao] of [
	['Aceitar', 'aceite'],
	['Recusar', 'recusa'],
] as const)
	for (const entreToques of [500, 700])
		test(`dois envios: o segundo toque em ${rotulo}, ${entreToques} ms depois, não responde pelo outro lead`, async ({
			page,
		}) => {
			const lida = { enviados: [daJuliana(120_000), daCarla(240_000)] }
			await abrirAB02(page, lida)
			const respondidos: string[] = []
			await page.route(/\/leads\/envios\/e\d\/(aceite|recusa)$/, async route => {
				respondidos.push(new URL(route.request().url()).pathname)
				await new Promise(pronto => setTimeout(pronto, 150))
				lida.enviados = [daCarla(200_000)]
				await json(route, { leadId: JULIANA, clienteId: null })
			})
			await expect(folha(page)).toContainText('Juliana Prado')
			await expect(page.locator('.dwhub-splash')).toHaveCount(0)
			const botao = folha(page).getByRole('button', { name: rotulo })
			await expect(botao).toBeEnabled()
			const caixa = await botao.boundingBox()
			if (!caixa) throw new Error('o botão não está na tela')
			const [x, y] = [caixa.x + caixa.width / 2, caixa.y + caixa.height / 2]
			await page.mouse.click(x, y)
			await page.waitForTimeout(entreToques)
			await page.mouse.click(x, y)

			await expect(folha(page)).toContainText('Carla da Captura')
			await page.waitForTimeout(600)
			expect(respondidos).toHaveLength(1)
			expect(respondidos[0]).toContain(`/e1/${acao}`)
			// passado o instante, ela responde
			await expect(folha(page).getByRole('button', { name: rotulo })).toBeEnabled()
			await folha(page).getByRole('button', { name: rotulo }).click()
			await expect.poll(() => respondidos.length).toBe(2)
		})

/**
 * O mesmo defeito no painel do computador: a linha do segundo lead sobe para o lugar da primeira, com o Aceitar debaixo
 * do cursor. O nome do arquivo é do celular, mas a API falsa e os envios são os mesmos.
 */
test.describe('no computador, a 1280 px', () => {
	test.use({ viewport: { width: 1280, height: 800 } })

	for (const [rotulo, acao] of [
		['Aceitar', 'aceite'],
		['Recusar', 'recusa'],
	] as const)
		for (const entreCliques of [500, 700])
			test(`dois envios no painel: o segundo clique em ${rotulo}, ${entreCliques} ms depois, não responde pelo outro lead`, async ({
				page,
			}) => {
				const lida = { enviados: [daJuliana(120_000), daCarla(240_000)] }
				await abrirAB02(page, lida)
				const respondidos: string[] = []
				await page.route(/\/leads\/envios\/e\d\/(aceite|recusa)$/, async route => {
					const caminho = new URL(route.request().url()).pathname
					respondidos.push(caminho)
					await new Promise(pronto => setTimeout(pronto, 150))
					lida.enviados = caminho.includes('/e1/') ? [daCarla(200_000)] : []
					await json(route, { leadId: JULIANA, clienteId: null })
				})
				await expect(page.locator('.dwhub-splash')).toHaveCount(0)
				const botao = painel(page).getByRole('button', { name: rotulo }).first()
				await expect(botao).toBeEnabled()
				const caixa = await botao.boundingBox()
				if (!caixa) throw new Error('o botão não está na tela')
				const [x, y] = [caixa.x + caixa.width / 2, caixa.y + caixa.height / 2]
				await page.mouse.click(x, y)
				await page.waitForTimeout(entreCliques)
				// a linha da Carla já está debaixo do cursor: sem isto, o clique cairia no vazio e o teste não provaria nada
				await expect(painel(page)).not.toContainText('Juliana Prado', { timeout: 200 })
				expect(
					await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.textContent, [x, y] as const),
				).toBe(rotulo)
				await page.mouse.click(x, y)

				await expect(painel(page)).toContainText('Carla da Captura')
				await page.waitForTimeout(600)
				expect(respondidos).toEqual([`/leads/envios/e1/${acao}`])
				// passado o instante, ela responde
				await painel(page).getByRole('button', { name: rotulo }).click()
				await expect.poll(() => respondidos.length).toBe(2)
			})
})
