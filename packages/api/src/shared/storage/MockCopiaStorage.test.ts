import { describe, expect, it } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { MockCopiaStorage } from './MockCopiaStorage'

const corpo = (texto: string) => new Blob([texto]).stream() as ReadableStream<Uint8Array>

describe('MockCopiaStorage · contrato do bucket de cópias', () => {
	it('sobe de stream e conta os bytes, e assina leitura do que existe', async () => {
		const bucket = new MockCopiaStorage()
		const { bytes } = await bucket.subir('copia/p1/g1.zip', corpo('conteúdo do zip'), 'application/zip')

		expect(bytes).toBe(new TextEncoder().encode('conteúdo do zip').byteLength)
		const url = await bucket.urlAssinada('copia/p1/g1.zip', 72 * 3600)
		expect(url.expiresAt.getTime()).toBeGreaterThan(Date.now())
	})

	it('duas assinaturas do mesmo arquivo são URLs diferentes', async () => {
		const bucket = new MockCopiaStorage()
		await bucket.subir('copia/p1/g1.pdf', new Uint8Array([1, 2, 3]), 'application/pdf')
		const [a, b] = await Promise.all([
			bucket.urlAssinada('copia/p1/g1.pdf', 60),
			bucket.urlAssinada('copia/p1/g1.pdf', 60),
		])
		expect(a.url).not.toBe(b.url)
	})

	it('recusa assinar o que não existe', async () => {
		const erro = await erroDe(new MockCopiaStorage().urlAssinada('copia/p1/nada.pdf', 60))
		expect(erro.code).toBe('ARQUIVO_NAO_ENCONTRADO')
	})

	it('lista um nível: pastas sem data, arquivos com data', async () => {
		const bucket = new MockCopiaStorage()
		await bucket.subir('copia/p1/g1.pdf', new Uint8Array([1]), 'application/pdf')
		await bucket.subir('copia/p2/g2.pdf', new Uint8Array([1]), 'application/pdf')

		const pastas = await bucket.listar('copia/')
		expect(pastas.map(p => [p.nome, p.criadoEm])).toEqual([
			['p1', null],
			['p2', null],
		])
		const arquivos = await bucket.listar('copia/p1/')
		expect(arquivos.map(a => a.nome)).toEqual(['g1.pdf'])
		expect(arquivos[0]?.criadoEm).toBeInstanceOf(Date)
	})

	it('remover o que já não está lá não é erro', async () => {
		const bucket = new MockCopiaStorage()
		await bucket.subir('copia/p1/g1.pdf', new Uint8Array([1]), 'application/pdf')
		await bucket.remover(['copia/p1/g1.pdf', 'copia/p1/sumiu.zip'])
		expect(bucket.guardadas.size).toBe(0)
	})
})
