import { afterAll, afterEach, beforeAll, describe, expect, it, mock, spyOn } from 'bun:test'
import { obterClienteAuth } from '../auth/cliente'
import { abrirArquivo, chamarApi, lerPerfilSemCache } from './api'
import { CHAVE_DO_MODO } from './modo'

/**
 * Task 118, passo 3 (C-9): os três caminhos que falam com a API (`chamarApi`, `buscarArquivo` e o
 * `lerPerfilSemCache` do login e da 05) levam o cabeçalho do modo corretor quando o navegador está nele, e nenhum fora.
 */

const API = 'https://api.test'
const ambiente = { ...process.env }
const fetchOriginal = globalThis.fetch
const armazemOriginal = (globalThis as { localStorage?: unknown }).localStorage

const dados = new Map<string, string>()
let pedidos: Headers[] = []

beforeAll(() => {
	process.env.NEXT_PUBLIC_API_URL = API
	process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://supabase.test'
	process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'anon'
	spyOn(obterClienteAuth().auth, 'getSession').mockResolvedValue({
		data: { session: { access_token: 'tk' } },
		error: null,
	} as never)
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		pedidos.push(new Headers(init?.headers))
		return new Response('{}', { status: 200 })
	}) as typeof fetch
	;(globalThis as { localStorage?: unknown }).localStorage = {
		getItem: (k: string) => dados.get(k) ?? null,
		setItem: (k: string, v: string) => void dados.set(k, v),
		removeItem: (k: string) => void dados.delete(k),
	}
})

afterEach(() => {
	dados.clear()
	pedidos = []
})

afterAll(() => {
	mock.restore()
	for (const chave of ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'])
		if (ambiente[chave] === undefined) delete process.env[chave]
		else process.env[chave] = ambiente[chave]
	globalThis.fetch = fetchOriginal
	;(globalThis as { localStorage?: unknown }).localStorage = armazemOriginal
})

async function chamarOsTres() {
	await chamarApi('/hub/corretor/visao-geral')
	await abrirArquivo('/documentos/d1/arquivo')
	await lerPerfilSemCache({ base: API, sessao: async () => ({ token: 'tk', email: null }) })
}

describe('hub · o cabeçalho do modo corretor', () => {
	it('no modo, as três chamadas levam X-Hub-Modo: corretor, junto do token', async () => {
		dados.set(CHAVE_DO_MODO, 'corretor')
		await chamarOsTres()
		expect(pedidos).toHaveLength(3)
		for (const cabecalhos of pedidos) {
			expect(cabecalhos.get('X-Hub-Modo')).toBe('corretor')
			expect(cabecalhos.get('Authorization')).toBe('Bearer tk')
		}
	})

	it('fora do modo, nenhuma leva o cabeçalho', async () => {
		await chamarOsTres()
		expect(pedidos).toHaveLength(3)
		for (const cabecalhos of pedidos) expect(cabecalhos.has('X-Hub-Modo')).toBe(false)
	})
})
