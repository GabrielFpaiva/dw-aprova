import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * A8 da supertask de 29/09 · com o movimento reduzido do sistema, nada se desloca no Hub.
 *
 * O Hub anima a entrada do corpo, a troca de aba (o conteúdo e o sublinhado), as linhas das listas
 * em cascata, o diálogo que abre e fecha e o aviso de sucesso. Com `prefers-reduced-motion: reduce`,
 * o `MotionConfig reducedMotion="user"` do layout tira o deslize do `motion`, e o bloco "Animações"
 * do `catalogo.css` troca as animações de CSS por um fade.
 *
 * O teste amostra, quadro a quadro, a transformação de tudo o que anima enquanto a pessoa age: com o
 * movimento reduzido, nenhum quadro tem deslocamento. O segundo teste é a prova de que a amostra
 * enxerga o movimento: sem a preferência, as mesmas ações deslocam.
 *
 * Playwright 1.56: o movimento reduzido vai em `contextOptions` (o `reducedMotion` direto no
 * `test.use` é ignorado).
 */

const API = 'http://localhost:3101'
const PROCESSO = '00000000-0000-4000-8000-00000000a008'

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

const ORDEM = [
	'DOCUMENTOS_RECEBIDOS',
	'SIMULACAO',
	'AGUARDANDO_ASSINATURA',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'CONFORME',
]

const PROCESSO_LIDO = {
	processo: {
		id: PROCESSO,
		cliente: 'Ana Paula Santos',
		protocolo: null,
		etapa: 'AGUARDANDO_ASSINATURA',
		naEtapaDesdeEm: '2026-09-27T15:00:00.000Z',
		unidade: 'Reserva do Vale · T2 · 704',
		corretor: 'Marina Souza',
	},
	contagem: { documentos: 3, simulacoes: 0, retornos: 0 },
	etapas: ORDEM.map((etapa, i) => ({
		etapa,
		estado: i < 2 ? 'feito' : i === 2 ? 'atual' : 'futuro',
		em: i <= 2 ? '2026-09-27T15:00:00.000Z' : null,
	})),
	complemento: {
		documentos: { quantidade: 3, ultimoAnexadoPor: 'Marina Souza' },
		simulacao: null,
		envio: { protocolo: null, enviadoEm: null },
		analise: { desdeEm: null, ultimoRetornoEm: null },
	},
	acoes: ['REGISTRAR_ENVIO'],
	limiteDeArquivoMb: 10,
	simulacoes: [],
	retornos: [],
	documentos: ['RG_CPF', 'COMPROVANTE_RENDA', 'COMPROVANTE_RESIDENCIA'].map((tipo, i) => ({
		id: `00000000-0000-4000-8000-00000000d00${i}`,
		tipo,
		situacao: 'AGUARDANDO_REVISAO',
		enviadoEm: '2026-09-27T15:00:00.000Z',
	})),
}

async function entrarNaC02(page: Page) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/**`, route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corresp-e2e', nome: 'Bruno Sales', papel: 'CORRESPONDENTE' })
		if (caminho === `/hub/correspondente/processos/${PROCESSO}`) return responder(route, 200, PROCESSO_LIDO)
		return responder(route, 404, { error: 'ROTA_NAO_ENCONTRADA' })
	})
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('bruno.sales@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	await page.goto(`/dwhub/financiamentos/${PROCESSO}`)
	await expect(page.getByRole('button', { name: 'Registrar envio externo' })).toBeVisible()
	// a splash e a entrada da primeira carga já passaram
	await page.waitForTimeout(400)
}

/** Tudo o que o Hub anima. */
const ANIMADOS = [
	'.dwhub-tela-corpo',
	'.dwhub-entra-ao-trocar > *',
	'.dwhub-aba-sublinhado',
	'.dwhub-item-menu-fundo',
	'.dwhub-tabela-linha',
	'.dwhub-lista > *',
	'.dwhub-dialogo',
	'.dwhub-aviso-flutuante',
]

/**
 * Faz a ação e amostra, a cada quadro por 500 ms, a transformação de cada elemento animado e a
 * posição do sublinhado. Devolve os quadros em que algo estava deslocado.
 */
async function deslocamentosDurante(page: Page, acao: () => Promise<void>): Promise<string[]> {
	await page.evaluate(seletores => {
		const w = window as unknown as { __deslocados: string[]; __amostrando: boolean }
		w.__deslocados = []
		w.__amostrando = true
		const inicio = performance.now()
		const sublinhado = new Set<number>()
		const quadro = () => {
			for (const el of document.querySelectorAll<HTMLElement>(seletores.join(','))) {
				const estilo = getComputedStyle(el)
				const t = estilo.transform
				if (t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)') w.__deslocados.push(`${el.className} ${t}`)
				// a aba nova desliza pelo `top` (um `transform` prenderia o diálogo fixo dentro dela)
				if (estilo.position === 'relative' && estilo.top !== '0px' && estilo.top !== 'auto')
					w.__deslocados.push(`${el.className} top ${estilo.top}`)
			}
			// o sublinhado pula de uma aba para a outra: uma terceira posição, só se deslizou
			const s = document.querySelector('.dwhub-aba-sublinhado')?.getBoundingClientRect().left
			if (s !== undefined) sublinhado.add(Math.round(s))
			if (sublinhado.size > 2) w.__deslocados.push(`sublinhado em ${[...sublinhado].join(', ')}`)
			if (performance.now() - inicio < 500) requestAnimationFrame(quadro)
			else w.__amostrando = false
		}
		requestAnimationFrame(quadro)
	}, ANIMADOS)
	await acao()
	await page.waitForFunction(() => !(window as unknown as { __amostrando: boolean }).__amostrando)
	return page.evaluate(() => (window as unknown as { __deslocados: string[] }).__deslocados)
}

/** As ações da C02 que animam: trocar de aba, abrir e fechar o diálogo, trocar de tela. */
async function agirNaC02(page: Page): Promise<Record<string, string[]>> {
	const aba = await deslocamentosDurante(page, () => page.getByRole('tab', { name: /Documentos/ }).click())
	await expect(page.getByText('Documento de identidade (RG, CPF ou carteira de motorista)')).toBeVisible()
	const abrir = await deslocamentosDurante(page, () =>
		page.getByRole('button', { name: 'Registrar envio externo' }).click(),
	)
	const dialogo = page.getByRole('dialog', { name: 'Registrar envio ao banco' })
	await expect(dialogo).toBeVisible()
	const fechar = await deslocamentosDurante(page, () =>
		dialogo.getByRole('button', { name: 'Cancelar' }).click(),
	)
	await expect(dialogo).toHaveCount(0)
	const tela = await deslocamentosDurante(page, () => page.getByRole('link', { name: 'Visão geral' }).click())
	await expect(page).toHaveURL(/\/dwhub$/)
	return { aba, abrir, fechar, tela }
}

test.describe('com movimento reduzido', () => {
	test.use({ contextOptions: { reducedMotion: 'reduce' } })

	test('nada se desloca: aba, lista, diálogo e troca de tela', async ({ page }) => {
		await entrarNaC02(page)
		expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
		expect(await agirNaC02(page)).toEqual({ aba: [], abrir: [], fechar: [], tela: [] })
	})
})

test.describe('sem a preferência', () => {
	test.use({ contextOptions: { reducedMotion: 'no-preference' } })

	test('as mesmas ações deslocam (a amostra enxerga o movimento)', async ({ page }) => {
		await entrarNaC02(page)
		const quadros = await agirNaC02(page)
		expect(quadros.aba.length).toBeGreaterThan(0)
		expect(quadros.abrir.length).toBeGreaterThan(0)
		expect(quadros.fechar.length).toBeGreaterThan(0)
		expect(quadros.tela.length).toBeGreaterThan(0)
	})
})
