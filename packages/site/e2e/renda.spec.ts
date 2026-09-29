import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B09 · Declarar renda (passo 0 da task 7, spec 2026-09-28-documentos-em-duas-levas): sem renda, a
 * sinalização recusa com `RENDA_NAO_DECLARADA`, e é aqui que o corretor resolve.
 *
 * `packages/api` não roda neste ambiente: a API falsa guarda a renda que o `PUT` recebeu e a devolve
 * na leitura seguinte, como `DeclararRenda` e `ListarDocumentosDoCliente` fariam. Que a sinalização
 * passa com a renda declarada é da API, e está em `SinalizarDocumentacaoAnexada.test.ts`.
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
	const estado = {
		renda: null as { tipo: string; valorMensalCentavos: number | null } | null,
		puts: [] as unknown[],
		falharPut: false,
	}
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname

		if (caminho === '/equipe/me') return responder(route, 200, CORRETOR)
		if (caminho === `/clientes/${CLIENTE}/renda` && req.method() === 'PUT') {
			const corpo = JSON.parse(req.postData() as string)
			estado.puts.push(corpo)
			if (estado.falharPut) return responder(route, 500, { error: 'ERRO_INESPERADO' })
			estado.renda = { tipo: corpo.tipo, valorMensalCentavos: corpo.valorMensalCentavos ?? null }
			return responder(route, 200, { renda: estado.renda })
		}
		if (caminho === `/clientes/${CLIENTE}/documentos`)
			return responder(route, 200, {
				cliente: { id: CLIENTE, nome: 'Ana Paula Santos' },
				levas: [
					{ leva: 'PRIMEIRA', itens: [], aprovados: 0, exigidos: estado.renda?.tipo === 'FORMAL' ? 4 : 2 },
				],
				outros: [],
				limiteDeArquivoMb: 10,
				negociacaoAtivaId: '00000000-0000-4000-8000-000000000002',
				correspondenteNaNegociacao: true,
				telefone: null,
				renda: estado.renda,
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

test.describe('B09 · Declarar renda', () => {
	test('sem renda, o corretor declara, e a B09 recarrega com ela', async ({ page }) => {
		const api = await entrarNaB09(page)
		await expect(page.getByText('Ainda não declarada')).toBeVisible()

		await page.getByRole('button', { name: 'Declarar renda' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Declarar renda' })
		await dialogo.getByLabel('Tipo de renda').selectOption('FORMAL')
		// A máscara digita reais (achado do percurso de 29/09: "3500" gravava R$ 35); a vírgula abre os centavos.
		await dialogo.getByLabel('Renda mensal (opcional)').pressSequentially('3500')
		await expect(dialogo.getByLabel('Renda mensal (opcional)')).toHaveValue('R$ 3.500')
		await dialogo.getByLabel('Renda mensal (opcional)').fill('')
		await dialogo.getByLabel('Renda mensal (opcional)').pressSequentially('2500,50')
		await expect(dialogo.getByLabel('Renda mensal (opcional)')).toHaveValue('R$ 2.500,50')
		await dialogo.getByRole('button', { name: 'Salvar renda' }).click()

		await expect(dialogo).toBeHidden()
		expect(api.puts).toEqual([{ tipo: 'FORMAL', valorMensalCentavos: 250_050 }])
		await expect(page.getByText('Formal · R$ 2.500,50 por mês')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Trocar' })).toBeVisible()

		// Ao trocar, o diálogo abre com o valor declarado já mascarado.
		await page.getByRole('button', { name: 'Trocar' }).click()
		await expect(
			page.getByRole('dialog', { name: 'Trocar a renda' }).getByLabel('Renda mensal (opcional)'),
		).toHaveValue('R$ 2.500,50')
	})

	test('o valor é opcional, e letra não entra no campo', async ({ page }) => {
		const api = await entrarNaB09(page)
		await page.getByRole('button', { name: 'Declarar renda' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Declarar renda' })
		await dialogo.getByLabel('Tipo de renda').selectOption('INFORMAL')
		await dialogo.getByLabel('Renda mensal (opcional)').pressSequentially('dois mil')
		await expect(dialogo.getByLabel('Renda mensal (opcional)')).toHaveValue('')
		await dialogo.getByRole('button', { name: 'Salvar renda' }).click()
		await expect(dialogo).toBeHidden()
		expect(api.puts).toEqual([{ tipo: 'INFORMAL' }])
		// Na região da renda: o diálogo leva 140 ms saindo (inerte e fora da árvore de acessibilidade,
		// por isso o `toBeHidden` já passou), e o `<option>Informal</option>` dele ainda está no DOM.
		await expect(
			page.getByRole('region', { name: 'Renda do cliente' }).getByText('Informal', { exact: true }),
		).toBeVisible()
	})

	test('falha da API mantém o diálogo aberto com o aviso', async ({ page }) => {
		const api = await entrarNaB09(page)
		api.falharPut = true
		await page.getByRole('button', { name: 'Declarar renda' }).click()
		const dialogo = page.getByRole('dialog', { name: 'Declarar renda' })
		await dialogo.getByLabel('Tipo de renda').selectOption('FORMAL')
		await dialogo.getByRole('button', { name: 'Salvar renda' }).click()

		await expect(dialogo.getByText('Não foi possível salvar a renda. Tente de novo.')).toBeVisible()
		await expect(page.getByText('Ainda não declarada')).toBeVisible()
	})
})
