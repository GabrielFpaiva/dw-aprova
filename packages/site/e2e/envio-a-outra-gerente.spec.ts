import { expect, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Task 118 (C-7, pendência `118-envio-a-outra-gerente`): outra gerente enviou um lead a Bia. O link do aviso traz Bia à
 * A02 dela, no modo gerente, que não aceita: o cartão "Atender como corretor" a leva à B02 no modo corretor, onde ela
 * aceita. A API é falsa (`page.route`) e responde pelo cabeçalho `X-Hub-Modo`, como o `papelEfetivo` da API de verdade.
 */

const API = 'http://localhost:3101'

function json(route: Route, corpo: unknown, status = 200) {
	return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) })
}

const daquiA = (ms: number) => new Date(Date.now() + ms).toISOString()
const noModo = (route: Route) => route.request().headers()['x-hub-modo'] === 'corretor'

/** A fila da A02 com um lead, como a de `envio-do-lead.spec.ts`. */
const fila = {
	indicadores: {
		naFila: 1,
		novosNaSemana: 1,
		contatoPendente: 0,
		vencendoOPrazo: 0,
		recuperadosNoMes: 0,
		recuperadosSobreContatados: 0,
	},
	prazoDeContatoDias: 2,
	contagem: { TODOS: 1, NOVO: 1, CONTATO_PENDENTE: 0, CONTATO_REALIZADO: 0, EM_AVALIACAO: 0, RECUPERADO: 0 },
	corretores: [],
	leads: [
		{
			id: 'l1',
			clienteId: null,
			cliente: 'Carla da Captura',
			cpf: null,
			corretor: null,
			corretorId: null,
			motivoDoBloqueio: null,
			esperandoDesdeEm: daquiA(-60_000),
			estado: 'NOVO',
			vencendoOPrazo: false,
			origem: 'INSTAGRAM',
			envio: { situacao: 'AGUARDANDO', corretor: 'Bia Costa', expiraEm: daquiA(4 * 60_000) },
			podeEnviar: false,
		},
	],
	paraEnviar: [],
	voce: { id: 'bia', nome: 'Bia Costa', email: 'bia@dwaprova.com.br' },
}

const B02 = {
	contagem: {
		TODOS: 0,
		NOVO: 0,
		CONTATO_PENDENTE: 0,
		CONTATO_REALIZADO: 0,
		EM_AVALIACAO: 0,
		RECUPERADO: 0,
		SEM_POSSIBILIDADE: 0,
	},
	leads: [],
	enviados: [
		{
			envioId: 'e1',
			leadId: 'l1',
			cliente: 'Carla da Captura',
			origem: 'INSTAGRAM',
			enviadoPor: 'Ana Lima',
			expiraEm: daquiA(4 * 60_000),
		},
	],
}

test('a gerente que recebeu o envio vai da A02 à B02 pelo cartão e aceita no modo corretor', async ({
	page,
}) => {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	await page.route(`${API}/equipe/me`, route =>
		json(route, {
			id: 'bia',
			nome: 'Bia Costa',
			papel: noModo(route) ? 'CORRETOR' : 'GERENTE',
			podeAtuarComoCorretor: true,
			noModoCorretor: noModo(route),
		}),
	)
	await page.route(/\/hub\/(dono|corretor)\/visao-geral$/, route => route.fulfill({ status: 500, body: '' }))
	await page.route(/\/hub\/dono\/leads(\?.*)?$/, route =>
		json(route, { ...fila, enviosParaVoce: [daquiA(4 * 60_000)] }),
	)
	await page.route(/\/hub\/corretor\/leads(\?.*)?$/, route =>
		noModo(route) ? json(route, B02) : json(route, { error: 'NAO_AUTORIZADO' }, 403),
	)
	const aceites: (string | undefined)[] = []
	await page.route(`${API}/leads/envios/e1/aceite`, route => {
		aceites.push(route.request().headers()['x-hub-modo'])
		return json(route, { leadId: 'l1', clienteId: null })
	})

	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('bia@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/, { timeout: 30_000 })

	await page.goto('/dwhub/leads/lista')
	const cartao = page.getByRole('button', { name: /Um lead foi enviado a você/ })
	await expect(cartao).toBeVisible({ timeout: 30_000 })
	await expect(cartao).toContainText('no modo corretor.')
	await cartao.click()

	await expect(page).toHaveURL(/\/dwhub\/leads$/)
	const painel = page.getByRole('region', { name: 'Enviados pelo Gerente' })
	await expect(painel).toContainText('Carla da Captura', { timeout: 30_000 })
	await painel.getByRole('button', { name: 'Aceitar' }).click()

	await expect.poll(() => aceites).toEqual(['corretor'])
	expect(await page.evaluate(() => localStorage.getItem('dwhub.modo'))).toBe('corretor')
})
