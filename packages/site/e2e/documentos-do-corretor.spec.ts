import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B09 · Anexar documento em modal (spec `2026-09-28-b09-anexar-em-modal-design.md`).
 *
 * `packages/api` não roda aqui: a leitura da B09 e os três passos do anexo (iniciar, PUT no storage,
 * confirmar) são mockados, com estado — depois de confirmar, a leitura devolve o documento em revisão,
 * como a API faria.
 */

const CLIENTE = '11111111-1111-4111-8111-111111111111'
const NEGOCIACAO = '22222222-2222-4222-8222-222222222222'
const DOCUMENTO = '33333333-3333-4333-8333-333333333333'
/** A API falsa (`NEXT_PUBLIC_API_URL` do `playwright.config.ts`). Prender o host evita casar a própria página. */
const API = 'http://localhost:3101'
const UPLOAD = `${API}/storage-falso/documento`

type Item = {
	tipo: string
	documento: null | {
		id: string
		negociacaoId: string | null
		situacao: string
		nomeArquivo: string
		origem: 'APP' | 'HUB'
		revisadoPor: string | null
		revisadoPorNome: string | null
		revisadoEm: string | null
		motivoDevolucao: string | null
		enviadoEm: string
	}
	acesso: { alcanca: true; porque: string } | null
	acessoTerminaEm: null
}

function leituraDaB09(
	opcoes: { anexado?: boolean; negociacaoAtiva?: boolean; correspondenteInativo?: boolean } = {},
) {
	const aprovado = (tipo: string): Item => ({
		tipo,
		documento: {
			id: `doc-${tipo}`,
			negociacaoId: null,
			situacao: 'APROVADO',
			nomeArquivo: `${tipo}.pdf`,
			origem: 'APP',
			revisadoPor: '9923c25f-4b1e-4c2a-8d3f-6a7b8c9d0e1f',
			revisadoPorNome: 'Rodrigo Caldas',
			revisadoEm: '2026-08-14T12:00:00.000Z',
			motivoDevolucao: null,
			enviadoEm: '2026-08-10T12:00:00.000Z',
		},
		acesso: { alcanca: true, porque: 'NEGOCIACAO_ABERTA' },
		acessoTerminaEm: null,
	})
	const residencia: Item = opcoes.anexado
		? {
				tipo: 'COMPROVANTE_RESIDENCIA',
				documento: {
					id: DOCUMENTO,
					negociacaoId: NEGOCIACAO,
					situacao: 'AGUARDANDO_REVISAO',
					nomeArquivo: 'residencia.pdf',
					origem: 'HUB',
					revisadoPor: null,
					revisadoPorNome: null,
					revisadoEm: null,
					motivoDevolucao: null,
					enviadoEm: '2026-09-28T12:00:00.000Z',
				},
				acesso: { alcanca: true, porque: 'NEGOCIACAO_ABERTA' },
				acessoTerminaEm: null,
			}
		: { tipo: 'COMPROVANTE_RESIDENCIA', documento: null, acesso: null, acessoTerminaEm: null }
	const itens = [
		aprovado('RG_CPF'),
		residencia,
		{ tipo: 'EXTRATO_BANCARIO', documento: null, acesso: null, acessoTerminaEm: null },
	]
	// o formato por leva da #98: a tela achata as levas numa lista só
	return {
		cliente: { id: CLIENTE, nome: 'Ana Paula Santos' },
		levas: [{ leva: 'PRIMEIRA', itens, aprovados: 1, exigidos: 3 }],
		outros: [],
		limiteDeArquivoMb: 1,
		negociacaoAtivaId: opcoes.negociacaoAtiva === false ? null : NEGOCIACAO,
		correspondenteNaNegociacao: opcoes.negociacaoAtiva !== false,
		avisoDoAnexo:
			opcoes.negociacaoAtiva === false ? null : opcoes.correspondenteInativo ? 'GERENTE' : 'CORRESPONDENTE',
		telefone: '83999994821',
		renda: null,
	}
}

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

/**
 * A API falsa da B09. `falharEnvio` faz o PUT no storage falhar; `atraso` segura a confirmação.
 * `jaNoStorage` é a retomada: o PUT falha porque o arquivo já subiu numa tentativa anterior, e a
 * confirmação o encontra. Sem ele, o PUT falho deixa o storage vazio e a confirmação recusa.
 */
async function mockarB09(
	page: Page,
	opcoes: {
		falharEnvio?: boolean
		jaNoStorage?: boolean
		atrasoMs?: number
		negociacaoAtiva?: boolean
		correspondenteInativo?: boolean
	} = {},
) {
	let anexado = false
	const iniciados: unknown[] = []
	await page.route(new RegExp(`^${API}/clientes/${CLIENTE}/documentos$`), route =>
		json(
			route,
			leituraDaB09({
				anexado,
				negociacaoAtiva: opcoes.negociacaoAtiva,
				correspondenteInativo: opcoes.correspondenteInativo,
			}),
		),
	)
	await page.route(new RegExp(`^${API}/documentos$`), async route => {
		if (route.request().method() !== 'POST') return route.fallback()
		iniciados.push(route.request().postDataJSON())
		return json(route, { documentoId: DOCUMENTO, uploadUrl: UPLOAD }, 201)
	})
	await page.route(UPLOAD, route =>
		opcoes.falharEnvio ? route.fulfill({ status: 500, body: '' }) : route.fulfill({ status: 200, body: '' }),
	)
	await page.route(new RegExp(`^${API}/documentos/${DOCUMENTO}/confirmar$`), async route => {
		if (opcoes.atrasoMs) await new Promise(r => setTimeout(r, opcoes.atrasoMs))
		if (opcoes.falharEnvio && !opcoes.jaNoStorage) return json(route, { error: 'DOCUMENTO_NAO_ENVIADO' }, 409)
		anexado = true
		return json(route, { id: DOCUMENTO })
	})
	return { iniciados }
}

async function entrarComoCorretor(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route('**/equipe/me', route =>
		json(route, { id: 'e2e', nome: 'Marcos Silva', papel: 'CORRETOR' }),
	)
	await page.route(/\/hub\/corretor\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

const modal = (page: Page) => page.getByRole('dialog', { name: 'Anexar novo documento' })
const linha = (page: Page, nome: string) => page.locator('.dwhub-linha-documento', { hasText: nome })
const arquivoPdf = {
	name: 'residencia.pdf',
	mimeType: 'application/pdf',
	buffer: Buffer.from('%PDF-1.4 teste'),
}

test.describe('B09 · Anexar documento em modal', () => {
	test('a lista ocupa a tela e o formulário não fica mais ao lado', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await expect(linha(page, 'Extrato bancário')).toBeVisible()
		await expect(page.getByText('Anexar novo documento')).toHaveCount(0)
		// anexo B, item 6: o nome de quem aprovou, nunca o id
		await expect(linha(page, 'RG')).toContainText('aprovado por Rodrigo Caldas')
		await expect(linha(page, 'RG')).not.toContainText('9923c25f')
	})

	test('"Anexar" na linha abre o modal com o tipo da linha, só leitura', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await linha(page, 'Comprovante de residência').getByRole('button', { name: 'Anexar' }).click()

		await expect(modal(page)).toBeVisible()
		const tipo = modal(page).getByLabel('Tipo do documento')
		await expect(tipo).toHaveValue('Comprovante de residência')
		await expect(tipo).toHaveAttribute('readonly', '')
		await expect(modal(page).getByRole('button', { name: 'Anexar ao processo' })).toBeDisabled()
	})

	test('"Anexar documento" da navbar abre com a escolha, só dos tipos que aceitam anexo', async ({
		page,
	}) => {
		await entrarComoCorretor(page)
		await mockarB09(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await page.getByRole('button', { name: 'Anexar documento' }).click()

		const tipo = modal(page).getByLabel('Tipo do documento')
		await expect(tipo.locator('option')).toHaveText([
			'Escolha o documento',
			'Comprovante de residência',
			'Extrato bancário',
		])
	})

	test('anexar fecha o modal, avisa e a linha já vem em revisão', async ({ page }) => {
		await entrarComoCorretor(page)
		const { iniciados } = await mockarB09(page, { atrasoMs: 400 })
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await linha(page, 'Comprovante de residência').getByRole('button', { name: 'Anexar' }).click()
		await modal(page).locator('input[type="file"]').setInputFiles(arquivoPdf)
		await modal(page).getByRole('button', { name: 'Anexar ao processo' }).click()

		// enquanto envia: o primário gira e o modal não fecha nem pelo Esc
		const anexando = modal(page).getByRole('button', { name: 'Anexando…' })
		await expect(anexando).toHaveAttribute('aria-busy', 'true')
		await page.keyboard.press('Escape')
		await expect(modal(page)).toBeVisible()

		await expect(modal(page)).toHaveCount(0)
		await expect(page.getByRole('status')).toContainText(
			'Comprovante de residência anexado. O correspondente foi avisado.',
		)
		await expect(linha(page, 'Comprovante de residência')).toContainText('Em revisão')
		expect(iniciados).toEqual([
			expect.objectContaining({
				negociacaoId: NEGOCIACAO,
				tipo: 'COMPROVANTE_RESIDENCIA',
				nomeArquivo: 'residencia.pdf',
			}),
		])
	})

	/** Task 48: com o correspondente inativo, o anexo avisa os Gerentes, e a B09 dizia que avisou ele. */
	test('com o correspondente inativo, o modal e o aviso dizem que o Gerente soube', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page, { correspondenteInativo: true })
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await linha(page, 'Comprovante de residência').getByRole('button', { name: 'Anexar' }).click()
		await expect(modal(page)).toContainText(
			'O correspondente deste cliente está inativo. O Gerente é avisado assim que você anexar.',
		)
		await modal(page).locator('input[type="file"]').setInputFiles(arquivoPdf)
		await modal(page).getByRole('button', { name: 'Anexar ao processo' }).click()

		await expect(page.getByRole('status')).toContainText(
			'Comprovante de residência anexado. O correspondente está inativo, e o Gerente foi avisado.',
		)
	})

	test('falha no envio deixa o modal aberto, com o erro e o arquivo', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page, { falharEnvio: true })
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await linha(page, 'Extrato bancário').getByRole('button', { name: 'Anexar' }).click()
		await modal(page).locator('input[type="file"]').setInputFiles(arquivoPdf)
		await modal(page).getByRole('button', { name: 'Anexar ao processo' }).click()

		await expect(modal(page).getByRole('alert')).toHaveText(
			'O arquivo não chegou ao servidor. Confira a conexão e tente de novo.',
		)
		await expect(modal(page)).toContainText('residencia.pdf')
		await expect(modal(page).getByRole('button', { name: 'Anexar ao processo' })).toBeEnabled()
	})

	/** Anexo B, item 26: o upload deu certo antes e o `/confirmar` falhou; o PUT de novo é recusado. */
	test('retomada: o PUT recusado não impede confirmar o arquivo que já subiu', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page, { falharEnvio: true, jaNoStorage: true })
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await linha(page, 'Comprovante de residência').getByRole('button', { name: 'Anexar' }).click()
		await modal(page).locator('input[type="file"]').setInputFiles(arquivoPdf)
		await modal(page).getByRole('button', { name: 'Anexar ao processo' }).click()

		await expect(modal(page)).toBeHidden()
		await expect(linha(page, 'Comprovante de residência')).toContainText('Em revisão')
	})

	/** Anexo B, item 27: soltar o arquivo abria o PDF na aba e saía do Hub. */
	test('soltar o arquivo na área de envio escolhe o arquivo, e a página fica', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)
		await linha(page, 'Comprovante de residência').getByRole('button', { name: 'Anexar' }).click()

		const transferencia = await page.evaluateHandle(() => {
			const dt = new DataTransfer()
			dt.items.add(new File(['%PDF-1.4 teste'], 'solto.pdf', { type: 'application/pdf' }))
			return dt
		})
		const area = modal(page).locator('[data-slot="area-envio"]')
		await area.dispatchEvent('dragover', { dataTransfer: transferencia })
		const soltou = await area.evaluate((el, dt) => {
			const evento = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })
			el.dispatchEvent(evento)
			return evento.defaultPrevented
		}, transferencia)

		expect(soltou).toBe(true)
		await expect(modal(page)).toContainText('solto.pdf')
		await expect(page).toHaveURL(new RegExp(`/dwhub/clientes/${CLIENTE}/documentos$`))
		await expect(modal(page).getByRole('button', { name: 'Anexar ao processo' })).toBeEnabled()
	})

	test('arquivo acima do limite: erro no modal, sem chamar a API', async ({ page }) => {
		await entrarComoCorretor(page)
		const { iniciados } = await mockarB09(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await linha(page, 'Extrato bancário').getByRole('button', { name: 'Anexar' }).click()
		await modal(page)
			.locator('input[type="file"]')
			.setInputFiles({ ...arquivoPdf, buffer: Buffer.alloc(2 * 1024 * 1024) })
		await modal(page).getByRole('button', { name: 'Anexar ao processo' }).click()

		await expect(modal(page).getByRole('alert')).toHaveText('O arquivo passa do limite de 1 MB.')
		expect(iniciados).toEqual([])
	})

	test('foco: entra no modal, Tab não sai dele, e ao fechar volta ao "Anexar" da linha', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page)
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		const anexar = linha(page, 'Extrato bancário').getByRole('button', { name: 'Anexar' })
		await anexar.click()
		// o foco entra no diálogo, e o primeiro Tab cai na área de envio
		await expect(modal(page)).toBeFocused()
		await page.keyboard.press('Tab')
		await expect(modal(page).locator('input[type="file"]')).toBeFocused()

		for (let i = 0; i < 6; i++) {
			await page.keyboard.press('Tab')
			expect(await modal(page).evaluate(el => el.contains(document.activeElement))).toBe(true)
		}

		await page.keyboard.press('Escape')
		await expect(modal(page)).toHaveCount(0)
		await expect(anexar).toBeFocused()
	})

	test('sem negociação ativa, nada abre o modal e a navbar diz por quê', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page, { negociacaoAtiva: false })
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		const navbar = page.getByRole('button', { name: 'Anexar documento' })
		await expect(navbar).toBeDisabled()
		await expect(navbar).toHaveAttribute('title', 'Sem negociação ativa, não há onde anexar.')
		await expect(linha(page, 'Extrato bancário').getByRole('button', { name: 'Anexar' })).toBeDisabled()
		await expect(modal(page)).toHaveCount(0)
	})

	test('na B16, "Anexar documentos" abre a aba Documentos com o modal aberto', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page)
		await page.route(new RegExp(`^${API}/hub/admin/clientes/${CLIENTE}$`), route =>
			json(route, {
				cliente: {
					id: CLIENTE,
					nome: 'Ana Paula Santos',
					cpf: '123.456.789-00',
					telefone: '83999994821',
					desdeEm: '2026-08-01T12:00:00.000Z',
					etapa: 'NEGOCIACAO_INICIADA',
				},
				contagem: { interesses: 1, documentos: 3, visitas: 0, historico: 0 },
				jornada: [],
				responsaveis: [{ papel: 'CORRETOR', nome: 'Marcos Silva' }],
				unidade: null,
				negociacaoId: NEGOCIACAO,
			}),
		)
		await page.route(new RegExp(`^${API}/hub/corretor/negociacoes/${NEGOCIACAO}$`), route =>
			json(route, {
				etapa: 'INICIADA',
				financiamento: null,
				documentacaoQueFalta: ['COMPROVANTE_RESIDENCIA'],
			}),
		)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)

		await page.getByRole('button', { name: 'Anexar documentos' }).first().click()

		await expect(modal(page)).toBeVisible()
		await expect(linha(page, 'Extrato bancário')).toBeVisible()

		// o pedido é atendido uma vez: sair da aba e voltar não reabre o modal
		await page.keyboard.press('Escape')
		await expect(modal(page)).toHaveCount(0)
		await page.getByRole('tab', { name: /Resumo/ }).click()
		await page.getByRole('tab', { name: /Documentos/ }).click()
		await expect(linha(page, 'Extrato bancário')).toBeVisible()
		await expect(modal(page)).toHaveCount(0)
	})

	/** Pedido de 29/09: abrir um documento mostra uma tela de carregamento até o arquivo chegar. */
	/** Anexo B, item 29: sem renda, o card dizia "Faltam: RENDA" e o botão abria o anexo. */
	test('na B16, sem renda, o próximo passo abre o "Declarar renda"', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page)
		await page.route(new RegExp(`^${API}/hub/admin/clientes/${CLIENTE}$`), route =>
			json(route, {
				cliente: {
					id: CLIENTE,
					nome: 'Ana Paula Santos',
					cpf: '123.456.789-00',
					telefone: '83999994821',
					desdeEm: '2026-08-01T12:00:00.000Z',
					etapa: 'NEGOCIACAO_INICIADA',
				},
				contagem: { interesses: 1, documentos: 3, visitas: 0, historico: 0 },
				jornada: [],
				responsaveis: [{ papel: 'CORRETOR', nome: 'Marcos Silva' }],
				unidade: null,
				negociacaoId: NEGOCIACAO,
			}),
		)
		await page.route(new RegExp(`^${API}/hub/corretor/negociacoes/${NEGOCIACAO}$`), route =>
			json(route, { etapa: 'INICIADA', financiamento: null, documentacaoQueFalta: ['RENDA', 'RG_CPF'] }),
		)
		await page.goto(`/dwhub/clientes/${CLIENTE}`)

		await expect(page.getByText('Faltam: RENDA')).toHaveCount(0)
		await page.getByRole('button', { name: 'Declarar renda' }).first().click()

		await expect(page.getByRole('dialog', { name: 'Declarar renda' })).toBeVisible()
		await expect(modal(page)).toHaveCount(0)
	})

	/**
	 * Review do Codex na #297: a renda e o estado civil declarados pela B09 embutida não avisavam a B16, e o card
	 * seguia pedindo a declaração até a página recarregar. A API falsa relê a negociação com o que o `PUT` gravou.
	 */
	test.describe('na B16, a declaração pela B09 embutida troca o próximo passo', () => {
		const declarar = async (page: Page, rota: string, falta: (declarado: boolean) => object) => {
			await entrarComoCorretor(page)
			await mockarB09(page)
			let declarado = false
			await page.route(new RegExp(`^${API}/clientes/${CLIENTE}/${rota}$`), route => {
				declarado = true
				return json(route, route.request().postDataJSON())
			})
			await page.route(new RegExp(`^${API}/hub/admin/clientes/${CLIENTE}$`), route =>
				json(route, {
					cliente: {
						id: CLIENTE,
						nome: 'Ana Paula Santos',
						cpf: '123.456.789-00',
						telefone: '83999994821',
						desdeEm: '2026-08-01T12:00:00.000Z',
						etapa: 'NEGOCIACAO_INICIADA',
					},
					contagem: { interesses: 1, documentos: 3, visitas: 0, historico: 0 },
					jornada: [],
					responsaveis: [{ papel: 'CORRETOR', nome: 'Marcos Silva' }],
					unidade: null,
					negociacaoId: NEGOCIACAO,
				}),
			)
			await page.route(new RegExp(`^${API}/hub/corretor/negociacoes/${NEGOCIACAO}$`), route =>
				json(route, falta(declarado)),
			)
			await page.goto(`/dwhub/clientes/${CLIENTE}`)
		}

		test('o estado civil: o card passa à segunda leva', async ({ page }) => {
			await declarar(page, 'estado-civil', declarado => ({
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				financiamento: { processoId: 'processo-1', etapa: 'AGUARDANDO_ASSINATURA', inconformidade: null },
				documentacaoQueFalta: declarado ? ['CERTIDAO_NASCIMENTO', 'FGTS'] : ['ESTADO_CIVIL', 'FGTS'],
				faltaSoASegundaLeva: declarado,
			}))

			await page.getByRole('button', { name: 'Declarar estado civil' }).first().click()
			const dialogo = page.getByRole('dialog', { name: 'Declarar estado civil' })
			await dialogo.getByLabel('Estado civil').selectOption('SOLTEIRO')
			await dialogo.getByRole('button', { name: 'Salvar estado civil' }).click()

			await expect(dialogo).toBeHidden()
			// o card fica no Resumo: a troca de aba não relê a negociação, quem relê é o aviso da B09
			await page.getByRole('tab', { name: /Resumo/ }).click()
			await expect(page.getByText('Anexar a segunda leva')).toBeVisible()
			await expect(page.getByText('Declarar o estado civil')).toHaveCount(0)
		})

		test('a renda: o card passa aos documentos', async ({ page }) => {
			await declarar(page, 'renda', declarado => ({
				etapa: 'INICIADA',
				financiamento: null,
				documentacaoQueFalta: declarado ? ['RG_CPF'] : ['RENDA', 'RG_CPF'],
			}))

			await page.getByRole('button', { name: 'Declarar renda' }).first().click()
			const dialogo = page.getByRole('dialog', { name: 'Declarar renda' })
			await dialogo.getByLabel('Tipo de renda').selectOption('FORMAL')
			await dialogo.getByRole('button', { name: 'Salvar renda' }).click()

			await expect(dialogo).toBeHidden()
			await page.getByRole('tab', { name: /Resumo/ }).click()
			await expect(page.getByText(/^Faltam: /)).toBeVisible()
			await expect(page.getByText('Declarar a renda')).toHaveCount(0)
		})
	})

	test('abrir um documento mostra "Abrindo o documento…" até o arquivo chegar', async ({ page }) => {
		await entrarComoCorretor(page)
		await mockarB09(page)
		await page.route(new RegExp(`^${API}/documentos/doc-RG_CPF/arquivo$`), async route => {
			await new Promise(r => setTimeout(r, 1200))
			return route.fulfill({
				status: 200,
				contentType: 'image/png',
				body: Buffer.from(
					'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
					'base64',
				),
			})
		})
		await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)

		await linha(page, 'Documento de identidade (RG, CPF ou carteira de motorista)')
			.getByRole('button', { name: 'Abrir' })
			.click()

		const carregando = page.locator('.dwhub-visualizador-carregando')
		await expect(carregando).toContainText('Abrindo o documento…')
		await expect(carregando).toContainText('RG_CPF.pdf')
		await expect(carregando).toHaveCount(0)
		await expect(page.locator('.dwhub-visualizador img')).toBeVisible()
	})
})
