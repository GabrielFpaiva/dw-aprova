import type { Page, Route } from '@playwright/test'
import { PORTAS } from './portas'

/**
 * A API de mentira da 05E (task 106-B): o app roda contra rotas interceptadas no navegador, sem banco nem servidor da
 * API. Rota registrada vence o servidor de verdade, então o spec vale com ou sem a API do `playwright.config.ts` no ar.
 */
const API = `http://localhost:${PORTAS.api}`

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization,content-type',
	'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
}

/** Uma foto de 1×1 que o `<img>` decodifica: a 05E a reduz para JPEG antes de enviar. */
export const FOTO_DE_TESTE = {
	name: 'conta-de-luz.png',
	mimeType: 'image/png',
	buffer: Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
		'base64',
	),
}

export type ApiDaComprovante = {
	/** O que a API recebeu em `POST /documentos/onboarding`, na ordem. */
	iniciados: { tipo: string; contentType: string }[]
	/** O que o storage recebeu em cada `PUT`: o tipo declarado e os bytes que subiram, na ordem. */
	subidos: { contentType: string; bytes: Buffer }[]
	/** Segura a resposta do `POST /documentos/onboarding` até `soltar()` (o envio fica "em andamento"). */
	segurar(): void
	soltar(): void
	/** Faz o próximo `POST /documentos/onboarding` falhar com este código (422). */
	falharProximoCom(codigo: string): void
}

/** A jornada na 05E: renda completa, comprovante por enviar. Confirmado o envio, passa para a 05F. */
export async function montarApiDaComprovante(page: Page): Promise<ApiDaComprovante> {
	const iniciados: ApiDaComprovante['iniciados'] = []
	const subidos: ApiDaComprovante['subidos'] = []
	let comprovanteEnviado = false
	let segurando: Promise<void> | null = null
	let soltar = () => {}
	let falha: string | null = null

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
				estado: 'DOCUMENTOS_PENDENTES',
				telaAtual: '05C-documentos-clt',
				tipoRenda: 'FORMAL',
				documentosEnviados: 2,
				documentosExigidos: 2,
				comprovanteEnviado,
				faltamDaRenda: [],
				devolvidos: [],
			})
		if (pathname === '/documentos/onboarding' && metodo === 'POST') {
			const corpo = route.request().postDataJSON() as { tipo: string; contentType: string }
			iniciados.push({ tipo: corpo.tipo, contentType: corpo.contentType })
			if (segurando) await segurando
			if (falha) {
				const codigo = falha
				falha = null
				return json(route, { error: codigo }, 422)
			}
			return json(route, { documentoId: 'doc-1', uploadUrl: `${API}/storage/doc-1`, documentosEnviados: 2 })
		}
		if (pathname.startsWith('/storage/') && metodo === 'PUT') {
			const requisicao = route.request()
			subidos.push({
				contentType: requisicao.headers()['content-type'] ?? '',
				bytes: requisicao.postDataBuffer() ?? Buffer.alloc(0),
			})
			return route.fulfill({ status: 200, headers: CORS })
		}
		if (pathname === '/documentos/onboarding/doc-1/confirmar') {
			comprovanteEnviado = true
			return json(route, { situacao: 'AGUARDANDO_REVISAO', documentosEnviados: 3 })
		}
		if (pathname === '/jornada/analise')
			return json(route, { estado: 'EM_ANALISE', telaAtual: '05G-preaprovacao-em-analise' })
		return json(route, { error: 'ROTA_SEM_MOCK', pathname }, 404)
	})

	return {
		iniciados,
		subidos,
		segurar() {
			segurando = new Promise<void>(r => {
				soltar = r
			})
		},
		soltar() {
			soltar()
			segurando = null
		},
		falharProximoCom(codigo) {
			falha = codigo
		},
	}
}
