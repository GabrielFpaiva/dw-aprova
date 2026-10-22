import type { Page, Route } from '@playwright/test'
import { PORTAS } from './portas'

/**
 * A API de mentira do estado civil (task 106-D): a 05B e a 20.1 rodam contra rotas interceptadas no navegador, sem
 * banco nem servidor da API. Rota registrada vence o servidor de verdade, então o spec vale com ou sem a API do
 * `playwright.config.ts` no ar.
 */
const API = `http://localhost:${PORTAS.api}`

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization,content-type',
	'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
}

export type EstadoCivilDeMentira = 'SOLTEIRO' | 'CASADO' | 'UNIAO_ESTAVEL' | 'DIVORCIADO' | 'VIUVO'

export type OpcoesDaApiDoEstadoCivil = {
	/** A chave `estadoCivil` da jornada: `undefined` = a API sem a rota nova (a chave nem vem); `null` = sem declaração. */
	estadoCivil: EstadoCivilDeMentira | null | undefined
	/**
	 * O corretor declara `SOLTEIRO` entre a leitura da jornada e o toque: a API de mentira passa a ter o estado civil, e o
	 * `PUT` com outro valor responde 409 `ESTADO_CIVIL_JA_DECLARADO`. A API real só recusa assim com o estado civil já
	 * declarado (e a negociação viva do cliente, que o `/negociacao` abaixo representa); com ele nulo, aceita.
	 */
	recusaComJaDeclarado?: boolean
}

export type ApiDoEstadoCivil = {
	/** Cada pedido de escrita que a API recebeu, na ordem (`"PUT /cliente/estado-civil"`, `"POST /jornada/renda"`). */
	pedidos: string[]
	/** O corpo de cada um, na mesma ordem. */
	corpos: unknown[]
	/** Os caminhos que o app pediu e a API de mentira não conhece: a tela errada acusa por aqui. */
	semMock: string[]
}

/** A jornada na 05B (renda por escolher) e a lista da 20.1 (certidão de nascimento por enviar). */
export async function montarApiDoEstadoCivil(
	page: Page,
	opcoes: OpcoesDaApiDoEstadoCivil,
): Promise<ApiDoEstadoCivil> {
	const pedidos: string[] = []
	const corpos: unknown[] = []
	const semMock: string[] = []
	let declarado = opcoes.estadoCivil

	await page.addInitScript(() => localStorage.setItem('dw.refresh', 'r1'))
	const json = (route: Route, corpo: unknown, status = 200) =>
		route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

	await page.route(`${API}/**`, async route => {
		const { pathname } = new URL(route.request().url())
		const metodo = route.request().method()
		if (metodo === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		if (pathname === '/clientes/sessao/renovar')
			return json(route, {
				token: 't1',
				expiraEm: '2099-01-01T00:00:00.000Z',
				refreshToken: 'r1',
				refreshExpiraEm: '2099-01-01T00:00:00.000Z',
			})
		if (pathname === '/jornada')
			return json(route, {
				estado: 'IDENTIDADE_CONFIRMADA',
				telaAtual: '05A-preaprovacao-introducao',
				tipoRenda: null,
				documentosEnviados: 0,
				documentosExigidos: 0,
				...(declarado === undefined ? {} : { estadoCivil: declarado }),
			})
		if (pathname === '/cliente/estado-civil' && metodo === 'PUT') {
			const corpo = route.request().postDataJSON() as { estadoCivil: EstadoCivilDeMentira }
			pedidos.push('PUT /cliente/estado-civil')
			corpos.push(corpo)
			if (opcoes.recusaComJaDeclarado) declarado = 'SOLTEIRO'
			if (declarado && declarado !== corpo.estadoCivil)
				return json(route, { error: 'ESTADO_CIVIL_JA_DECLARADO' }, 409)
			declarado = corpo.estadoCivil
			return json(route, { estadoCivil: corpo.estadoCivil })
		}
		if (pathname === '/jornada/renda' && metodo === 'POST') {
			pedidos.push('POST /jornada/renda')
			corpos.push(route.request().postDataJSON())
			return json(route, { estado: 'DOCUMENTOS_PENDENTES', telaAtual: '05C-documentos-clt' })
		}
		if (pathname === '/negociacao')
			return json(route, {
				id: 'neg-1',
				etapa: 'INICIADA',
				empreendimentoId: null,
				preferenciaAndar: null,
				unidadeId: null,
				bloco: null,
				numero: null,
				valor: null,
				corretor: null,
				atualizadoEm: null,
			})
		if (pathname === '/financiamento') return json(route, { error: 'PROCESSO_NAO_ENCONTRADO' }, 404)
		if (pathname === '/meus-documentos')
			return json(route, {
				// a certidão vem do estado declarado (`certidaoDo`): a API a omite com o estado civil nulo. A API de antes
				// (sem a chave) segue com a de nascimento, que era a lista dela.
				itens:
					declarado === null
						? []
						: [
								{
									tipo:
										declarado === undefined || declarado === 'SOLTEIRO' || declarado === 'UNIAO_ESTAVEL'
											? 'CERTIDAO_NASCIMENTO'
											: 'CERTIDAO_ESTADO_CIVIL',
									situacao: 'FALTA',
									documentoId: null,
									enviaPeloApp: true,
								},
							],
			})
		semMock.push(`${metodo} ${pathname}`)
		return json(route, { error: 'ROTA_SEM_MOCK', pathname }, 404)
	})

	return { pedidos, corpos, semMock }
}
