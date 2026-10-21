import { afterAll, beforeAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test'
import { obterClienteAuth } from '../auth/cliente'
import { loginComSessaoEncerrada } from '../auth/sair'
import { abrirArquivo, chamarApi, levaAoAvisoDaContaDesativada, reiniciarTravaDeSaidaParaTeste } from './api'

/**
 * Task 106.9, a fiação dos dois caminhos de `fetch` do Hub (`chamarApi` e `buscarArquivo`): o 403
 * `CONTA_DESATIVADA` leva ao aviso por `location.replace`, uma vez só, e o 401 que chega junto não manda
 * ao login por cima. A decisão em si (`saidaDaResposta`) está em `api.test.ts`. A trava de "saindo" é
 * do módulo; cada caso começa com ela aberta (`reiniciarTravaDeSaidaParaTeste`).
 */

const API = 'https://api.test'
const ambiente = { ...process.env }
const fetchOriginal = globalThis.fetch
const janelaOriginal = (globalThis as { window?: unknown }).window

let destinos: string[] = []
let pagina = '/dwhub/clientes'
let busca = ''
let respostas: Record<string, () => Response> = {}
let saidas = 0

const desativada = () => new Response(JSON.stringify({ error: 'CONTA_DESATIVADA' }), { status: 403 })
const vencida = () => new Response(JSON.stringify({ error: 'NAO_AUTENTICADO' }), { status: 401 })
/** O `sair()` do 401 espera o `signOut` antes do `replace`. */
const umaVolta = () => new Promise(resolver => setTimeout(resolver, 0))

beforeAll(() => {
	process.env.NEXT_PUBLIC_API_URL = API
	process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://supabase.test'
	process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'anon'
	const auth = obterClienteAuth().auth
	spyOn(auth, 'getSession').mockResolvedValue({
		data: { session: { access_token: 'tk' } },
		error: null,
	} as never)
	spyOn(auth, 'signOut').mockImplementation(async () => {
		saidas += 1
		return { error: null }
	})
	globalThis.fetch = (async (url: string) => {
		const responder = respostas[new URL(url).pathname]
		if (!responder) throw new Error(`sem resposta para ${url}`)
		return responder()
	}) as typeof fetch
	;(globalThis as { window?: unknown }).window = {
		location: {
			get pathname() {
				return pagina
			},
			get search() {
				return busca
			},
			replace: (destino: string) => destinos.push(destino),
		},
	}
})

beforeEach(() => {
	reiniciarTravaDeSaidaParaTeste()
	destinos = []
	saidas = 0
	pagina = '/dwhub/clientes'
	busca = ''
	respostas = {
		'/hub/corretor/clientes': desativada,
		'/hub/corretor/visao-geral': vencida,
		'/documentos/d1/arquivo': desativada,
		'/documentos/d2/arquivo': vencida,
	}
})

afterAll(() => {
	mock.restore()
	for (const chave of ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'])
		if (ambiente[chave] === undefined) delete process.env[chave]
		else process.env[chave] = ambiente[chave]
	globalThis.fetch = fetchOriginal
	;(globalThis as { window?: unknown }).window = janelaOriginal
	reiniciarTravaDeSaidaParaTeste()
})

/** O aviso com a tela de onde a pessoa saiu (`?destino=`): reativada, ela volta lá (task 106.9, §4). */
const AVISO_DE_CLIENTES = '/dwhub/conta-desativada?destino=%2Fdwhub%2Fclientes'

describe('hub · a conta desativada no chamarApi', () => {
	it('403 CONTA_DESATIVADA leva ao aviso, por replace, sem encerrar a sessão', async () => {
		await expect(chamarApi('/hub/corretor/clientes')).rejects.toMatchObject({ codigo: 'CONTA_DESATIVADA' })
		await umaVolta()
		expect(destinos).toEqual([AVISO_DE_CLIENTES])
		expect(saidas).toBe(0)
		expect(levaAoAvisoDaContaDesativada()).toBe(true)
	})

	it('o destino leva a query da tela, e o início do Hub não vira parâmetro', async () => {
		busca = '?aba=NOVO'
		await expect(chamarApi('/hub/corretor/clientes')).rejects.toMatchObject({ codigo: 'CONTA_DESATIVADA' })
		reiniciarTravaDeSaidaParaTeste()
		pagina = '/dwhub'
		busca = ''
		await expect(chamarApi('/hub/corretor/clientes')).rejects.toMatchObject({ codigo: 'CONTA_DESATIVADA' })
		await umaVolta()
		expect(destinos).toEqual([
			'/dwhub/conta-desativada?destino=%2Fdwhub%2Fclientes%3Faba%3DNOVO',
			'/dwhub/conta-desativada',
		])
	})

	it('401 segue no caminho da sessão encerrada: sai e vai ao login com a tela de onde saiu', async () => {
		await expect(chamarApi('/hub/corretor/visao-geral')).rejects.toMatchObject({ status: 401 })
		await umaVolta()
		expect(saidas).toBe(1)
		expect(destinos).toEqual([loginComSessaoEncerrada('/dwhub/clientes')])
		expect(levaAoAvisoDaContaDesativada()).toBe(false)
	})

	it('na própria tela do aviso, o 403 não redireciona', async () => {
		pagina = '/dwhub/conta-desativada'
		await expect(chamarApi('/hub/corretor/clientes')).rejects.toMatchObject({ codigo: 'CONTA_DESATIVADA' })
		await umaVolta()
		expect(destinos).toEqual([])
		expect(levaAoAvisoDaContaDesativada()).toBe(false)
	})

	it('o 403 e o 401 juntos: um só redirecionamento, o do primeiro', async () => {
		await Promise.allSettled([
			chamarApi('/hub/corretor/clientes'),
			chamarApi('/hub/corretor/visao-geral'),
			chamarApi('/hub/corretor/clientes'),
		])
		await umaVolta()
		expect(destinos).toEqual([AVISO_DE_CLIENTES])
		expect(saidas).toBe(0)
	})
})

describe('hub · a conta desativada no buscarArquivo', () => {
	it('403 CONTA_DESATIVADA leva ao aviso', async () => {
		await expect(abrirArquivo('/documentos/d1/arquivo')).rejects.toMatchObject({ codigo: 'CONTA_DESATIVADA' })
		await umaVolta()
		expect(destinos).toEqual([AVISO_DE_CLIENTES])
		expect(saidas).toBe(0)
	})

	it('401 segue no caminho da sessão encerrada', async () => {
		await expect(abrirArquivo('/documentos/d2/arquivo')).rejects.toMatchObject({ status: 401 })
		await umaVolta()
		expect(saidas).toBe(1)
		expect(destinos).toEqual([loginComSessaoEncerrada('/dwhub/clientes')])
	})

	it('na própria tela do aviso, o 403 não redireciona', async () => {
		pagina = '/dwhub/conta-desativada'
		await expect(abrirArquivo('/documentos/d1/arquivo')).rejects.toMatchObject({ codigo: 'CONTA_DESATIVADA' })
		await umaVolta()
		expect(destinos).toEqual([])
	})

	it('o arquivo recusado primeiro decide; as leituras e o 401 que chegam depois não redirecionam', async () => {
		await expect(abrirArquivo('/documentos/d1/arquivo')).rejects.toMatchObject({ status: 403 })
		await Promise.allSettled([chamarApi('/hub/corretor/visao-geral'), abrirArquivo('/documentos/d2/arquivo')])
		await umaVolta()
		expect(destinos).toEqual([AVISO_DE_CLIENTES])
		expect(saidas).toBe(0)
	})
})
