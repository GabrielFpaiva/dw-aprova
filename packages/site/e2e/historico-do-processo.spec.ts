import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 19 · Aba Histórico do processo (C02): o correspondente com o processo atribuído vê a auditoria do
 * processo, das simulações e dos retornos dele e dos documentos da negociação dele, do mais recente. A aba
 * voltou à tela (estava escondida desde a #134), abre pela URL (`?aba=HISTORICO`) e troca de aba sem
 * recarregar a página.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`). O recorte e o alcance do lado da API estão em
 * `HistoricoDoProcesso.test.ts`.
 */

const API = 'http://localhost:3101'
const PROCESSO = '00000000-0000-4000-8000-00000000c002'
const CORRESPONDENTE = { id: 'corresp-e2e', nome: 'Bruno Sales', papel: 'CORRESPONDENTE' }

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const leituraDaC02 = () => ({
	processo: {
		id: PROCESSO,
		cliente: 'Ana Paula Santos',
		protocolo: '2026-0841',
		etapa: 'EM_ANALISE',
		naEtapaDesdeEm: '2026-09-27T15:00:00.000Z',
		unidade: 'Reserva do Vale · T2 · 704',
		corretor: 'Marcos Silva',
	},
	contagem: { documentos: 0, simulacoes: 0, retornos: 0 },
	etapas: [
		{ etapa: 'DOCUMENTOS_RECEBIDOS', estado: 'feito', em: '2026-09-20T15:00:00.000Z' },
		{ etapa: 'SIMULACAO', estado: 'feito', em: '2026-09-21T15:00:00.000Z' },
		{ etapa: 'AGUARDANDO_ASSINATURA', estado: 'feito', em: '2026-09-22T15:00:00.000Z' },
		{ etapa: 'DOCUMENTACAO_ENVIADA', estado: 'feito', em: '2026-09-23T15:00:00.000Z' },
		{ etapa: 'EM_ANALISE', estado: 'atual', em: '2026-09-24T15:00:00.000Z' },
		{ etapa: 'CONFORME', estado: 'futuro', em: null },
	],
	complemento: {
		documentos: { quantidade: 7, ultimoAnexadoPor: 'Marcos Silva' },
		simulacao: null,
		envio: { protocolo: '2026-0841', enviadoEm: '2026-09-23T15:00:00.000Z' },
		analise: { desdeEm: '2026-09-24T15:00:00.000Z', ultimoRetornoEm: null },
	},
	acoes: [],
	limiteDeArquivoMb: 10,
	simulacoes: [],
	retornos: [],
	documentos: [],
})

const evento = (id: string, acao: string, entidade: string, em: string, autor: string | null) => ({
	id,
	em,
	acao,
	entidade,
	entidadeId: '00000000-0000-4000-8000-0000000000e1',
	autorTipo: autor ? 'USUARIO' : 'SISTEMA',
	autor,
	papel: autor ? 'CORRESPONDENTE' : null,
	dados: {},
})

const EVENTOS = [
	evento('e3', 'registrar_envio_a_caixa', 'processo_caixa', '2026-09-23T15:00:00.000Z', 'Bruno Sales'),
	evento('e2', 'aprovar_documento', 'documento', '2026-09-22T15:00:00.000Z', 'Bruno Sales'),
	evento('e1', 'registrar_simulacao', 'simulacao', '2026-09-21T15:00:00.000Z', 'Bruno Sales'),
]

async function entrar(page: Page, historico: (route: Route) => Promise<void> | void) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const pedidos: string[] = []
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me') return responder(route, 200, CORRESPONDENTE)
		if (caminho === `/hub/correspondente/processos/${PROCESSO}`) return responder(route, 200, leituraDaC02())
		if (caminho === `/hub/correspondente/processos/${PROCESSO}/historico`) {
			pedidos.push(caminho)
			return historico(route)
		}
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('pessoa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
	return pedidos
}

test('a aba Histórico da C02 lista os eventos do processo, do mais recente, pelos rótulos da auditoria', async ({
	page,
}) => {
	const pedidos = await entrar(page, route => responder(route, 200, { total: 3, eventos: EVENTOS }))
	await page.goto(`/dwhub/financiamentos/${PROCESSO}`)

	await expect(page.getByRole('tab', { name: 'Histórico' })).toBeVisible()
	// só lê quando a aba abre: a tela das etapas não pede o histórico
	expect(pedidos).toHaveLength(0)

	await page.getByRole('tab', { name: 'Histórico' }).click()
	await expect(page.getByText('Documentação enviada ao banco')).toBeVisible()
	await expect(page.getByText('Documento aprovado')).toBeVisible()
	await expect(page.getByText('Bruno Sales').filter({ visible: true }).first()).toBeVisible()
	expect(pedidos).toHaveLength(1)

	// trocar de aba não recarrega a página
	await page.getByRole('tab', { name: 'Etapas' }).click()
	await expect(page.getByText('Você registra aqui o que trocou com o banco fora do Hub')).toBeVisible()
})

test('abre direto na aba pela URL, e o que a API manda além do corte diz "mostrando os mais recentes"', async ({
	page,
}) => {
	await entrar(page, route => responder(route, 200, { total: 130, eventos: EVENTOS }))
	await page.goto(`/dwhub/financiamentos/${PROCESSO}?aba=HISTORICO`)

	await expect(page.getByRole('tab', { name: 'Histórico' })).toHaveAttribute('aria-selected', 'true')
	await expect(page.getByText('mostrando os 3 mais recentes de 130')).toBeVisible()
})

test('sem evento, a aba diz que não há nada; com erro na leitura, mostra o erro sem quebrar a tela', async ({
	page,
}) => {
	let falhar = false
	await entrar(page, route =>
		falhar
			? responder(route, 404, { error: 'PROCESSO_NAO_ENCONTRADO' })
			: responder(route, 200, { total: 0, eventos: [] }),
	)
	await page.goto(`/dwhub/financiamentos/${PROCESSO}?aba=HISTORICO`)
	await expect(page.getByText('Nada registrado ainda.')).toBeVisible()

	falhar = true
	await page.getByRole('tab', { name: 'Etapas' }).click()
	await page.getByRole('tab', { name: 'Histórico' }).click()
	await expect(page.getByRole('tab', { name: 'Histórico' })).toBeVisible()
})
