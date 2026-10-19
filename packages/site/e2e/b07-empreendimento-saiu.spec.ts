import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * B07 · O empreendimento saiu da venda entre a leitura e a confirmação (task 101, A4). O corretor chegou pela
 * B05 com `?interesse=X` e não clicou em rádio nenhum: X vem marcado só pela URL. A API recusa o
 * `POST /negociacoes` com 409 `EMPREENDIMENTO_INDISPONIVEL` e a releitura traz X indisponível.
 *
 * O que o caso prova: a marcação não pula sozinha para Y (o corretor nunca escolheu Y e o próximo toque
 * iniciaria uma negociação que ele não pediu), o botão de iniciar fica desligado e um novo toque não manda
 * um segundo POST.
 */

const API = 'http://localhost:3101'
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const CLIENTE = '00000000-0000-4000-8000-0000000000c1'
const INTERESSE_X = '00000000-0000-4000-8000-0000000000a1'
const INTERESSE_Y = '00000000-0000-4000-8000-0000000000a2'

const responder = (route: Route, status: number, corpo: unknown) =>
	route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

function opcao(interesseId: string, unidade: string, disponivel: boolean, motivo: string | null) {
	return {
		interesseId,
		unidadeId: null,
		preferenciaAndar: null,
		unidade,
		andar: null,
		quartos: 2,
		metragem: '60',
		valor: '300000.00',
		disponivel,
		motivo,
	}
}

function leitura(xDisponivel: boolean) {
	return {
		clienteId: CLIENTE,
		cliente: 'Ana Paula Santos',
		opcoes: [
			opcao(INTERESSE_X, 'Reserva do Vale', xDisponivel, xDisponivel ? null : 'Fora da venda'),
			opcao(INTERESSE_Y, 'Vista Norte', true, null),
		],
	}
}

async function montar(page: Page) {
	const api = { leituras: 0, posts: [] as unknown[], xDisponivel: true, releituraFalha: false }
	await page.route(`${API}/**`, async route => {
		const req = route.request()
		if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		if (caminho === '/equipe/me')
			return responder(route, 200, { id: 'corretor-e2e', nome: 'Marcos Silva', papel: 'CORRETOR' })
		if (caminho === '/hub/corretor/negociacao/nova' && req.method() === 'GET') {
			api.leituras += 1
			// a releitura depois da recusa cai (500): a tela não pode dizer que a lista foi atualizada
			if (api.releituraFalha && !api.xDisponivel) return responder(route, 500, { error: 'ERRO_INTERNO' })
			return responder(route, 200, leitura(api.xDisponivel))
		}
		if (caminho === '/negociacoes' && req.method() === 'POST') {
			api.posts.push(req.postDataJSON())
			// o empreendimento de X saiu da venda: a releitura já o traz indisponível
			api.xDisponivel = false
			return responder(route, 409, { error: 'EMPREENDIMENTO_INDISPONIVEL' })
		}
		return responder(route, 500, { error: 'ROTA_NAO_PREVISTA', caminho })
	})
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('marcos@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	return api
}

test('B07: empreendimento de X sai da venda no POST (409): a marcação não pula para Y, o iniciar fica desligado e não há segundo POST', async ({
	page,
}) => {
	const api = await montar(page)
	await page.goto(`/dwhub/negociacoes/nova?cliente=${CLIENTE}&interesse=${INTERESSE_X}`)

	const radioX = page.getByRole('radio', { name: /Reserva do Vale/ })
	const radioY = page.getByRole('radio', { name: /Vista Norte/ })
	await expect(radioX).toBeChecked()
	await expect(radioY).not.toBeChecked()

	// o botão do rodapé e o da navbar têm o mesmo nome; o primeiro toque vai pelo que estiver ligado
	await page.getByRole('button', { name: 'Iniciar negociação' }).last().click()
	await expect.poll(() => api.posts.length).toBe(1)
	expect(api.posts[0]).toEqual({ interesseId: INTERESSE_X })

	await expect(
		page.getByRole('alert').filter({ hasText: 'Esse empreendimento saiu da venda.' }),
	).toBeVisible()
	await expect.poll(() => api.leituras).toBeGreaterThan(1)
	// a releitura trouxe X indisponível
	await expect(radioX).toBeDisabled()

	// certo: o corretor nunca escolheu Y, então Y não pode ter ficado marcado
	await expect.soft(radioY, 'a marcação não pode pular sozinha para Y').not.toBeChecked()
	for (const botao of await page.getByRole('button', { name: 'Iniciar negociação' }).all())
		await expect.soft(botao, 'sem imóvel marcado, iniciar fica desligado').toBeDisabled()

	// e um novo toque, por onde der, não manda um segundo POST
	for (const botao of await page.getByRole('button', { name: 'Iniciar negociação' }).all())
		await botao.click({ force: true, timeout: 1_000 }).catch(() => undefined)
	expect.soft(api.posts, 'nenhum segundo POST').toHaveLength(1)
})

test('B07: o 409 seguido de releitura que falha (500) não diz que a lista foi atualizada e manda atualizar a página', async ({
	page,
}) => {
	const api = await montar(page)
	api.releituraFalha = true
	await page.goto(`/dwhub/negociacoes/nova?cliente=${CLIENTE}&interesse=${INTERESSE_X}`)
	await expect(page.getByRole('radio', { name: /Reserva do Vale/ })).toBeChecked()

	await page.getByRole('button', { name: 'Iniciar negociação' }).last().click()
	await expect.poll(() => api.posts.length).toBe(1)
	// a releitura foi tentada e falhou
	await expect.poll(() => api.leituras).toBeGreaterThan(1)

	const alerta = page.getByRole('alert').filter({ hasText: 'Esse empreendimento saiu da venda.' })
	await expect(alerta).toBeVisible()
	await expect(alerta).not.toContainText('A lista foi atualizada')
	await expect(alerta).toContainText('Atualize a página para ver a situação de agora.')
})
