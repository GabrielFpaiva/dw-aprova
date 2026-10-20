import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B09 · Declarar estado civil (task 105): ele decide a certidão da segunda leva, e o envio ao banco recusa
 * com `ESTADO_CIVIL_NAO_DECLARADO` sem ele. Quem entrou pelo app ou por lead não o tem: é aqui que o
 * corretor resolve, como a renda (`renda.spec.ts`).
 *
 * `packages/api` não roda neste ambiente: a API falsa guarda o estado civil que o `PUT` recebeu e o devolve
 * na leitura seguinte, como `DeclararEstadoCivil` e `ListarDocumentosDoCliente` fariam. Que o envio passa
 * com ele declarado é da API, e está em `MarcosDaAssinatura.test.ts`.
 */

const API = 'http://localhost:3101'
const CLIENTE = '00000000-0000-4000-8000-000000000001'
const CORRETOR = { id: 'corretor-e2e', nome: 'Caio Rocha', papel: 'CORRETOR' }

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

async function montarApi(page: Page) {
	const estado = { estadoCivil: null as string | null, puts: [] as unknown[], falharPut: false }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname

		if (caminho === '/equipe/me') return responder(route, 200, CORRETOR)
		if (caminho === `/clientes/${CLIENTE}/estado-civil` && req.method() === 'PUT') {
			const corpo = JSON.parse(req.postData() as string)
			estado.puts.push(corpo)
			if (estado.falharPut) return responder(route, 500, { error: 'ERRO_INESPERADO' })
			estado.estadoCivil = corpo.estadoCivil
			return responder(route, 200, { estadoCivil: estado.estadoCivil })
		}
		if (caminho === `/clientes/${CLIENTE}/documentos`)
			return responder(route, 200, {
				cliente: { id: CLIENTE, nome: 'Ana Paula Santos' },
				levas: [
					{ leva: 'PRIMEIRA', itens: [], aprovados: 0, exigidos: 4 },
					{
						leva: 'SEGUNDA',
						// a certidão da vaga é a que a API pede para o estado civil (`certidaoDo`); o painel lê dela
						itens: [
							...(estado.estadoCivil
								? [{ tipo: 'CERTIDAO_ESTADO_CIVIL', documento: null, acesso: null, acessoTerminaEm: null }]
								: []),
							{ tipo: 'FGTS', documento: null, acesso: null, acessoTerminaEm: null },
						],
						aprovados: 0,
						exigidos: estado.estadoCivil ? 2 : 1,
					},
				],
				outros: [],
				limiteDeArquivoMb: 10,
				negociacaoAtivaId: '00000000-0000-4000-8000-000000000002',
				correspondenteNaNegociacao: true,
				telefone: null,
				renda: { tipo: 'FORMAL', valorMensalCentavos: null },
				estadoCivil: estado.estadoCivil,
			})
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	return estado
}

async function entrarNaB09(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const api = await montarApi(page)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('caio.rocha@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto(`/dwhub/clientes/${CLIENTE}/documentos`)
	await expect(page.getByText('Documentos de Ana Paula Santos')).toBeVisible()
	return api
}

test.describe('B09 · Declarar estado civil', () => {
	test('sem estado civil, o corretor declara, e a B09 diz a certidão da segunda leva', async ({ page }) => {
		const api = await entrarNaB09(page)
		const painel = page.getByRole('region', { name: 'Estado civil do cliente' })
		await expect(painel.getByText('Ainda não declarado')).toBeVisible()

		await painel.getByRole('button', { name: 'Declarar estado civil' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Declarar estado civil' })
		await dialogo.getByLabel('Estado civil').selectOption('CASADO')
		await dialogo.getByRole('button', { name: 'Salvar estado civil' }).click()

		await expect(dialogo).toBeHidden()
		expect(api.puts).toEqual([{ estadoCivil: 'CASADO' }])
		await expect(painel.getByText('Casado(a)', { exact: true })).toBeVisible()
		await expect(painel.getByText(/certidão de estado civil: a de casamento/)).toBeVisible()

		// Ao trocar, o diálogo abre com o declarado.
		await painel.getByRole('button', { name: 'Trocar' }).click()
		await expect(
			page.getByRole('dialog', { name: 'Trocar o estado civil' }).getByLabel('Estado civil'),
		).toHaveValue('CASADO')
	})

	test('falha da API mantém o diálogo aberto com o aviso', async ({ page }) => {
		const api = await entrarNaB09(page)
		api.falharPut = true
		await page.getByRole('button', { name: 'Declarar estado civil' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Declarar estado civil' })
		await dialogo.getByLabel('Estado civil').selectOption('SOLTEIRO')
		await dialogo.getByRole('button', { name: 'Salvar estado civil' }).click()

		await expect(dialogo.getByText('Não foi possível salvar o estado civil. Tente de novo.')).toBeVisible()
		await expect(page.getByText('Ainda não declarado')).toBeVisible()
	})
})
