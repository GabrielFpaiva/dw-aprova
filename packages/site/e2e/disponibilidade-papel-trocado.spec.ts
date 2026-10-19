import { expect, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * C06 · o papel trocado com a tela aberta (task 101, A17; review do Codex na #276). Outro Gerente troca o
 * papel do correspondente enquanto ele está na C06, e o "Aceitar novos processos" volta 422
 * `DISPONIBILIDADE_NAO_SE_APLICA`. Reler só a disponibilidade deixava o perfil do cache dizendo
 * "correspondente", e a pessoa seguia na C06 velha: a tela relê o perfil também, e o `ExigePapel` a tira
 * dali pelo papel novo.
 *
 * `packages/api` não roda aqui: a API é falsa (`page.route`), com um pega-tudo que responde 500 ao que o
 * teste não previu.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({
		status,
		headers: CORS,
		contentType: 'application/json',
		body: JSON.stringify(corpo),
	})
}

const DISPONIBILIDADE = {
	disponivel: true,
	processosAtivos: 0,
	maiorCarga: false,
	concluidosNoMes: 2,
	mediaConcluidosDaEquipe: 2,
	tempoMedioDeAnaliseDias: 4,
	equipe: [{ id: 'r1', nome: 'Rafael Costa', processos: 0, voce: true }],
}

test('papel trocado com a C06 aberta: a recusa da disponibilidade relê o perfil e tira a pessoa da C06', async ({
	page,
}) => {
	// o pega-tudo vem primeiro: no Playwright, a rota registrada por último tem precedência
	await page.route(new RegExp(`^${API}/`), route =>
		route.request().method() === 'OPTIONS'
			? route.fulfill({ status: 204, headers: CORS })
			: json(route, { error: 'NAO_MOCKADO' }, 500),
	)
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	let papel = 'CORRESPONDENTE'
	let leiturasDoPerfil = 0
	await page.route(`${API}/equipe/me`, route => {
		leiturasDoPerfil++
		return json(route, { id: 'r1', nome: 'Rafael Costa', papel })
	})
	await page.route(`${API}/notificacoes/preferencias`, route =>
		json(route, { emailPorTipo: { PROCESSO_ATRIBUIDO: true }, frequencia: 'IMEDIATO' }),
	)
	await page.route(`${API}/hub/correspondente/disponibilidade`, route =>
		papel === 'CORRESPONDENTE' ? json(route, DISPONIBILIDADE) : json(route, { error: 'NAO_AUTORIZADO' }, 403),
	)
	await page.route(`${API}/equipe/r1/disponibilidade`, route => {
		if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		// outro Gerente trocou o papel enquanto a C06 estava aberta
		papel = 'CORRETOR'
		return json(route, { error: 'DISPONIBILIDADE_NAO_SE_APLICA' }, 422)
	})

	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('rafael.costa@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })
	await page.goto('/dwhub/disponibilidade')
	const interruptor = page.getByRole('switch', { name: /Aceitar novos processos/ })
	await expect(interruptor).toBeEnabled({ timeout: 30_000 })
	const leiturasAntes = leiturasDoPerfil

	await interruptor.click()

	await expect(page).toHaveURL(
		/\/dwhub\/sem-permissao\?pagina=Minha(%20|\+)disponibilidade&exigido=CORRESPONDENTE/,
	)
	expect(leiturasDoPerfil).toBeGreaterThan(leiturasAntes)
})
