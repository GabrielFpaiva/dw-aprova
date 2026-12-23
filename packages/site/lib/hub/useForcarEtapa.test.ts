import { afterAll, beforeAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test'
import { obterClienteAuth } from '../auth/cliente'
import { montarSemDom } from '../testes/semDom'
import { digitadoVazio } from './forcarEtapa'
import { useForcarEtapa } from './useForcarEtapa'

/**
 * Segunda revisão da #441: o diálogo do forçar não se recuperava do `ETAPA_MUDOU`. Ficava aberto com o `de` velho, e o
 * segundo clique dava 409 de novo. Agora a recusa de tela velha relê, fecha o diálogo e deixa o texto fora dele; as
 * outras recusas continuam no diálogo, que ainda vale.
 */

const API = 'https://api.test'
const ambiente = { ...process.env }
const fetchOriginal = globalThis.fetch
const janelaOriginal = (globalThis as { window?: unknown }).window
let resposta: () => Response = () => new Response('{}', { status: 200 })
let corpos: unknown[] = []

beforeAll(() => {
	process.env.NEXT_PUBLIC_API_URL = API
	process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://supabase.test'
	process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'anon'
	spyOn(obterClienteAuth().auth, 'getSession').mockResolvedValue({
		data: { session: { access_token: 'tk' } },
		error: null,
	} as never)
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		corpos.push(init?.body ? JSON.parse(String(init.body)) : null)
		return resposta()
	}) as typeof fetch
	// o `chamarApi` olha a página na recusa (o 401 e a conta desativada tiram do Hub): a 409 não sai dela
	;(globalThis as { window?: unknown }).window = {
		location: { pathname: '/dwhub/financiamentos/p1', search: '', replace: () => {} },
	}
})

beforeEach(() => {
	corpos = []
})

afterAll(() => {
	mock.restore()
	for (const chave of ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'])
		if (ambiente[chave] === undefined) delete process.env[chave]
		else process.env[chave] = ambiente[chave]
	globalThis.fetch = fetchOriginal
	;(globalThis as { window?: unknown }).window = janelaOriginal
})

const recusa =
	(codigo: string, status = 409) =>
	() =>
		new Response(JSON.stringify({ error: codigo }), { status })

function montar() {
	let atual: ReturnType<typeof useForcarEtapa> | undefined
	const avisos: string[] = []
	let relidas = 0
	const montado = montarSemDom(() => {
		atual = useForcarEtapa(
			'processo_caixa',
			'p1',
			async () => {
				relidas += 1
				return true
			},
			texto => avisos.push(texto),
		)
		return null
	}, {})
	const hook = () => atual as ReturnType<typeof useForcarEtapa>
	const preencher = () => {
		hook().abrir('AVANCAR', { de: 'DOCUMENTACAO_ENVIADA', temCredito: true, avisados: [] })
		hook().mudar({
			...digitadoVazio(),
			para: 'EM_ANALISE',
			motivo: 'Feito por fora do Hub com a construtora',
		})
	}
	return { hook, preencher, avisos, relidas: () => relidas, desmontar: montado.desmontar }
}

describe('useForcarEtapa · a recusa de tela velha (segunda revisão da #441)', () => {
	it('ETAPA_MUDOU: relê, fecha o diálogo e deixa o aviso fora dele; abrir de novo o limpa', async () => {
		resposta = recusa('ETAPA_MUDOU')
		const t = montar()
		t.preencher()
		await t.hook().salvar()

		expect(t.relidas()).toBe(1)
		expect(t.hook().direcao).toBeNull()
		expect(t.hook().erro).toBeUndefined()
		expect(t.hook().erroForaDoDialogo).toContain('A etapa mudou')
		expect(corpos).toHaveLength(1)

		// abrir de novo é com a tela relida: o aviso de fora sai
		t.preencher()
		expect(t.hook().direcao).toBe('AVANCAR')
		expect(t.hook().erroForaDoDialogo).toBeUndefined()
		t.desmontar()
	})

	it('a correção aberta que chegou depois da leitura também fecha, com o "Corrigido" no texto', async () => {
		resposta = recusa('CORRECAO_EM_ABERTO')
		const t = montar()
		t.preencher()
		await t.hook().salvar()
		expect(t.hook().direcao).toBeNull()
		expect(t.hook().erroForaDoDialogo).toContain('Corrigido')
		t.desmontar()
	})

	it('a recusa que não é de tela velha fica no diálogo, que segue aberto', async () => {
		resposta = recusa('PROTOCOLO_JA_USADO')
		const t = montar()
		t.preencher()
		await t.hook().salvar()
		expect(t.relidas()).toBe(0)
		expect(t.hook().direcao).toBe('AVANCAR')
		expect(t.hook().erro).toContain('protocolo')
		expect(t.hook().erroForaDoDialogo).toBeUndefined()
		t.desmontar()
	})
})
