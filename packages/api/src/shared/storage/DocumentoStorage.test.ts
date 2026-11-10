import { afterAll, describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { erroDe } from '@test/support/erro'
import { soCom } from '@test/support/recursos'
import type { DocumentoStorage } from './DocumentoStorage'
import { MockDocumentoStorage } from './MockDocumentoStorage'
import { SupabaseDocumentoStorage } from './SupabaseDocumentoStorage'

const CONTEUDO = 'conteudo do documento'

/** Sem isto o bucket local junta lixo de toda rodada de teste. */
const criados = new Set<string>()

afterAll(async () => {
	const storage = new SupabaseDocumentoStorage()
	await Promise.all([...criados].map(path => tryCatchAsync(() => storage.remove(path))))
})

function caminhoNovo(sufixo = 'rg.pdf'): string {
	const path = `teste/${crypto.randomUUID()}/${sufixo}`
	criados.add(path)
	return path
}

function codigo(error: unknown): string {
	return (error as BaseError).code
}

/** Sobe o arquivo de verdade pela URL assinada, que é como o app do cliente vai subir. */
async function enviarDeVerdade(storage: DocumentoStorage, path: string): Promise<void> {
	const { url } = await storage.signedUploadUrl(path)

	const resposta = await fetch(url, {
		method: 'PUT',
		headers: { 'content-type': 'application/pdf' },
		body: CONTEUDO,
	})

	expect(resposta.status).toBe(200)
}

/** Simula o PUT que conclui o envio, separado da assinatura. */
async function enviarNoMock(storage: DocumentoStorage, path: string): Promise<void> {
	await storage.signedUploadUrl(path)
	;(storage as MockDocumentoStorage).enviados.set(path, {
		bytes: new TextEncoder().encode(CONTEUDO),
		contentType: 'application/pdf',
	})
}

/**
 * O mesmo contrato rodado nas duas implementações.
 *
 * Sem isto o mock vira ficção: ele responderia sucesso onde o Supabase responde erro, e o
 * usecase passaria no teste sem nunca ter tratado o caso que a tela precisa mostrar.
 */
function contrato(
	nome: string,
	criar: () => DocumentoStorage,
	enviar: (storage: DocumentoStorage, path: string) => Promise<void>,
	itRede: typeof it,
) {
	describe(`${nome} · contrato`, () => {
		itRede('assina a URL de envio com prazo no futuro', async () => {
			const storage = criar()

			const { url, expiresAt } = await storage.signedUploadUrl(caminhoNovo())

			expect(url).toContain('token=')
			expect(expiresAt.getTime()).toBeGreaterThan(Date.now())
		})

		itRede('assinar upload não cria arquivo nem metadados', async () => {
			const storage = criar()
			const path = caminhoNovo()
			await storage.signedUploadUrl(path)
			expect(await erroDe(storage.metadados(path))).toMatchObject({ code: 'ARQUIVO_NAO_ENCONTRADO' })
		})

		itRede('lê o tamanho e MIME reais sem baixar o corpo', async () => {
			const storage = criar()
			const path = caminhoNovo()
			await enviar(storage, path)
			expect(await storage.metadados(path)).toEqual({
				tamanhoBytes: new TextEncoder().encode(CONTEUDO).byteLength,
				contentType: 'application/pdf',
			})
		})

		itRede('assina leitura de arquivo que existe, com o prazo pedido', async () => {
			const storage = criar()
			const path = caminhoNovo()
			await enviar(storage, path)

			const { url, expiresAt } = await storage.signedDownloadUrl(path, 60)

			expect(url).toContain('token=')
			expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 50_000)
			expect(expiresAt.getTime()).toBeLessThan(Date.now() + 70_000)
		})

		itRede('recusa assinar leitura de arquivo que não existe', async () => {
			const storage = criar()

			const { error } = await tryCatchAsync(() => storage.signedDownloadUrl(caminhoNovo(), 60))

			expect(codigo(error)).toBe('ARQUIVO_NAO_ENCONTRADO')
		})

		itRede('baixa os bytes e o content-type do que foi enviado', async () => {
			const storage = criar()
			const path = caminhoNovo()
			await enviar(storage, path)

			const { bytes, contentType } = await storage.baixar(path)

			expect(new TextDecoder().decode(bytes)).toBe(CONTEUDO)
			expect(contentType).toBe('application/pdf')
		})

		itRede('recusa baixar chave que não existe', async () => {
			const storage = criar()

			const { error } = await tryCatchAsync(() => storage.baixar(caminhoNovo()))

			expect(codigo(error)).toBe('ARQUIVO_NAO_ENCONTRADO')
		})

		it('recusa baixar chave inválida', async () => {
			const storage = criar()

			const { error } = await tryCatchAsync(() => storage.baixar('teste/certidão.pdf'))

			expect(codigo(error)).toBe('CHAVE_INVALIDA')
		})

		itRede('remove o arquivo', async () => {
			const storage = criar()
			const path = caminhoNovo()
			await enviar(storage, path)

			await storage.remove(path)

			const { error } = await tryCatchAsync(() => storage.signedDownloadUrl(path, 60))
			expect(codigo(error)).toBe('ARQUIVO_NAO_ENCONTRADO')
		})

		itRede('erra ao remover o que não está lá', async () => {
			const storage = criar()

			const { error } = await tryCatchAsync(() => storage.remove(caminhoNovo()))

			expect(codigo(error)).toBe('ARQUIVO_NAO_ENCONTRADO')
		})

		/**
		 * O Supabase recusa chave fora do ASCII, e num produto brasileiro o cliente manda
		 * `certidão.pdf` no primeiro dia. A recusa é explícita para o chamador saber que a
		 * chave do objeto é dele para gerar — o nome original é dado do agregado.
		 */
		itRede(
			'enviar pela API guarda o arquivo, e baixar devolve os mesmos bytes (task 29, frente 4)',
			async () => {
				const storage = criar()
				const path = caminhoNovo('rg.pdf')
				const bytes = new TextEncoder().encode(CONTEUDO)

				await storage.enviar(path, bytes, 'application/pdf')

				const baixado = await storage.baixar(path)
				expect(new TextDecoder().decode(baixado.bytes)).toBe(CONTEUDO)
				expect(baixado.contentType).toBe('application/pdf')
			},
		)

		itRede('enviar pela API não sobrescreve o que já está lá', async () => {
			const storage = criar()
			const path = caminhoNovo('rg.pdf')
			await storage.enviar(path, new TextEncoder().encode(CONTEUDO), 'application/pdf')

			expect(await erroDe(storage.enviar(path, new Uint8Array([1]), 'application/pdf'))).toMatchObject({
				code: 'FALHA_NO_ARMAZENAMENTO',
			})
			expect(new TextDecoder().decode((await storage.baixar(path)).bytes)).toBe(CONTEUDO)
		})

		it('recusa caminho com acento', async () => {
			const storage = criar()

			const { error } = await tryCatchAsync(() => storage.signedUploadUrl('teste/certidão.pdf'))

			expect(codigo(error)).toBe('CHAVE_INVALIDA')
		})

		it('recusa caminho vazio', async () => {
			const storage = criar()

			const { error } = await tryCatchAsync(() => storage.signedUploadUrl(''))

			expect(codigo(error)).toBe('CHAVE_INVALIDA')
		})
	})
}

const supabase = await soCom('Supabase local', import.meta.path)

contrato('MockDocumentoStorage', () => new MockDocumentoStorage(), enviarNoMock, it)
contrato('SupabaseDocumentoStorage', () => new SupabaseDocumentoStorage(), enviarDeVerdade, supabase.it)

describe('SupabaseDocumentoStorage · bucket privado', () => {
	supabase.it('sobe pela URL assinada e lê de volta o mesmo conteúdo', async () => {
		const storage = new SupabaseDocumentoStorage()
		const path = caminhoNovo()
		await enviarDeVerdade(storage, path)

		const { url } = await storage.signedDownloadUrl(path, 60)
		const resposta = await fetch(url)

		expect(resposta.status).toBe(200)
		expect(await resposta.text()).toBe(CONTEUDO)
	})

	/**
	 * A razão de o bucket ser privado. Se isto passar a devolver 200, o documento com CPF e
	 * foto do cliente virou link aberto, e o acesso que expira das telas B09 e C03 deixou de
	 * significar coisa alguma.
	 */
	supabase.it('não entrega o arquivo pela mesma URL sem o token', async () => {
		const storage = new SupabaseDocumentoStorage()
		const path = caminhoNovo()
		await enviarDeVerdade(storage, path)

		const { url } = await storage.signedDownloadUrl(path, 60)
		const semToken = url.split('?')[0] as string

		expect((await fetch(semToken)).ok).toBe(false)
	})

	supabase.it('não entrega o arquivo pela rota pública do bucket', async () => {
		const storage = new SupabaseDocumentoStorage()
		const path = caminhoNovo()
		await enviarDeVerdade(storage, path)

		const publica = `${process.env.SUPABASE_URL}/storage/v1/object/public/documentos/${path}`

		expect((await fetch(publica)).ok).toBe(false)
	})

	/** Espaço e parênteses o storage aceita; o que ele recusa é o caractere fora do ASCII. */
	supabase.it('trata caminho com espaço e parênteses', async () => {
		const storage = new SupabaseDocumentoStorage()
		const path = caminhoNovo('comprovante de renda (marco).pdf')
		await enviarDeVerdade(storage, path)

		const { url } = await storage.signedDownloadUrl(path, 60)

		expect((await fetch(url)).status).toBe(200)
	})

	it('exige a configuração em vez de assinar contra um destino vazio', () => {
		const url = process.env.SUPABASE_URL
		delete process.env.SUPABASE_URL

		try {
			expect(() => new SupabaseDocumentoStorage()).toThrow('SUPABASE_URL')
		} finally {
			if (url !== undefined) process.env.SUPABASE_URL = url
		}
	})
})
