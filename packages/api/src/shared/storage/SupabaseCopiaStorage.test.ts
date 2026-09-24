import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import { erroDe } from '@test/support/erro'
import { SupabaseCopiaStorage } from './SupabaseCopiaStorage'

const fetchDeVerdade = globalThis.fetch

/**
 * Um "Supabase" que lê o corpo até o fim, como o de verdade faz no upload. Se o stream falhar do
 * nosso lado, a leitura rejeita com o erro dele — é o que o `fetch` real faz com o corpo em stream.
 */
function storageQueLeOCorpo(): typeof fetch {
	return (async (_url: unknown, init?: RequestInit) => {
		await new Response(init?.body as ReadableStream<Uint8Array>).arrayBuffer()
		return new Response(JSON.stringify({ Key: 'ok' }), { status: 200 })
	}) as typeof fetch
}

describe('SupabaseCopiaStorage · o erro do stream chega como ele é', () => {
	const ambiente = { url: process.env.SUPABASE_URL, chave: process.env.SUPABASE_SERVICE_ROLE_KEY }

	beforeEach(() => {
		process.env.SUPABASE_URL = 'http://storage.teste'
		process.env.SUPABASE_SERVICE_ROLE_KEY = 'chave-de-teste'
		globalThis.fetch = storageQueLeOCorpo()
	})

	afterEach(() => {
		globalThis.fetch = fetchDeVerdade
		process.env.SUPABASE_URL = ambiente.url
		process.env.SUPABASE_SERVICE_ROLE_KEY = ambiente.chave
	})

	it('zip que passa do teto é COPIA_GRANDE_DEMAIS, não falha genérica de armazenamento', async () => {
		const grandeDemais = new ReadableStream<Uint8Array>({
			start(controle) {
				controle.enqueue(new Uint8Array([1, 2, 3]))
				controle.error(new BaseError('COPIA_GRANDE_DEMAIS', { limite: 3 }))
			},
		})

		const erro = await erroDe(
			new SupabaseCopiaStorage().subir('copia/p/g.zip', grandeDemais, 'application/zip'),
		)
		expect(erro.code).toBe('COPIA_GRANDE_DEMAIS')
	})

	it('listar passa de página até a última', async () => {
		const offsets: number[] = []
		globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
			const { offset } = JSON.parse(String(init?.body)) as { offset: number }
			offsets.push(offset)
			const quantos = offset < 2000 ? 1000 : 3
			const itens = Array.from({ length: quantos }, (_, i) => ({ name: `p${offset + i}`, created_at: null }))
			return new Response(JSON.stringify(itens), { status: 200 })
		}) as typeof fetch

		const itens = await new SupabaseCopiaStorage().listar('copia/')
		expect(offsets).toEqual([0, 1000, 2000])
		expect(itens).toHaveLength(2003)
	})

	it('a rede fora do ar continua FALHA_NO_ARMAZENAMENTO', async () => {
		globalThis.fetch = (async () => {
			throw new TypeError('fetch failed')
		}) as unknown as typeof fetch

		const erro = await erroDe(
			new SupabaseCopiaStorage().subir('copia/p/g.pdf', new Uint8Array([1]), 'application/pdf'),
		)
		expect(erro.code).toBe('FALHA_NO_ARMAZENAMENTO')
	})
})
