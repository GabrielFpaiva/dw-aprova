import { describe, expect, it } from 'bun:test'
import { MockDocumentoStorage, MockFotoStorage } from '@shared/storage'
import { capaDaGaleria, ehFotoPublica, galeriaKey, urlsDaGaleria, urlsPublicasDaGaleria } from './galeria'

/** Conta quais chaves foram assinadas, e falha de propósito numa delas. */
class StorageQueConta extends MockDocumentoStorage {
	readonly assinadas: string[] = []
	constructor(private readonly quebrada?: string) {
		super()
	}
	override async signedDownloadUrl(path: string, expiresInSeconds: number) {
		this.assinadas.push(path)
		if (path === this.quebrada) throw new Error('storage fora do ar')
		return super.signedDownloadUrl(path, expiresInSeconds)
	}
}

const imagem = { bytes: new Uint8Array(), contentType: 'image/png' }

describe('estoque · capa da galeria', () => {
	it('para na primeira imagem que existe: não assina o resto da galeria', async () => {
		const storage = new StorageQueConta('galeria/depois.png')
		storage.enviados.set('galeria/capa.png', imagem)
		storage.enviados.set('galeria/depois.png', imagem)

		const capa = await capaDaGaleria(
			['negociacao/123/rg.pdf', 'galeria/ausente.jpg', 'galeria/capa.png', 'galeria/depois.png'],
			{ documentos: storage, fotos: new MockFotoStorage() },
		)

		expect(capa).toContain('/galeria/capa.png')
		expect(storage.assinadas).toEqual(['galeria/ausente.jpg', 'galeria/capa.png'])
	})

	it('sem imagem que exista, null', async () => {
		const fotos = new MockFotoStorage()
		expect(await capaDaGaleria([], { documentos: new StorageQueConta(), fotos })).toBeNull()
		expect(
			await capaDaGaleria(['galeria/ausente.jpg'], { documentos: new StorageQueConta(), fotos }),
		).toBeNull()
	})
})

/**
 * Task 74: a foto nova vai para o bucket público `empreendimentos` (`fotos/<uuid>.ext`) e sai por URL
 * pública; a antiga (`galeria/…`, no bucket privado de documentos) segue assinada. As duas convivem
 * na mesma galeria, na ordem dela.
 */
describe('estoque · galeria nos dois buckets', () => {
	it('a chave aceita a foto do bucket público e a antiga do privado; o resto, não', () => {
		expect(galeriaKey.safeParse('fotos/0b7c.png').success).toBe(true)
		expect(galeriaKey.safeParse('galeria/0b7c.png').success).toBe(true)
		expect(galeriaKey.safeParse('negociacao/123/rg.pdf').success).toBe(false)
		expect(galeriaKey.safeParse('fotos/../rg.pdf').success).toBe(false)
		expect(ehFotoPublica('fotos/0b7c.png')).toBe(true)
		expect(ehFotoPublica('galeria/0b7c.png')).toBe(false)
	})

	it('URLs na ordem da galeria: a pública sem assinar, a antiga assinada, a antiga ausente pulada', async () => {
		const documentos = new StorageQueConta()
		documentos.enviados.set('galeria/antiga.png', imagem)
		const fotos = new MockFotoStorage()

		const urls = await urlsDaGaleria(
			[
				'fotos/nova.png',
				'galeria/ausente.jpg',
				'galeria/antiga.png',
				'negociacao/1/rg.pdf',
				'fotos/outra.jpg',
			],
			{ documentos, fotos },
		)

		expect(urls).toEqual([
			fotos.urlPublica('fotos/nova.png'),
			expect.stringContaining('/galeria/antiga.png?token='),
			fotos.urlPublica('fotos/outra.jpg'),
		])
		expect(documentos.assinadas).toEqual(['galeria/ausente.jpg', 'galeria/antiga.png'])
	})

	it('capa pública não assina nada; capa antiga continua assinada', async () => {
		const documentos = new StorageQueConta()
		documentos.enviados.set('galeria/antiga.png', imagem)
		const fotos = new MockFotoStorage()

		expect(await capaDaGaleria(['fotos/capa.png', 'galeria/antiga.png'], { documentos, fotos })).toBe(
			fotos.urlPublica('fotos/capa.png'),
		)
		expect(documentos.assinadas).toEqual([])
		expect(await capaDaGaleria(['galeria/antiga.png', 'fotos/capa.png'], { documentos, fotos })).toContain(
			'/galeria/antiga.png?token=',
		)
	})

	it('a leitura só pública ignora a foto antiga: não assina nem expõe o bucket privado', () => {
		const fotos = new MockFotoStorage()
		expect(
			urlsPublicasDaGaleria(['galeria/antiga.png', 'fotos/a.png', 'negociacao/1/rg.pdf'], fotos),
		).toEqual([fotos.urlPublica('fotos/a.png')])
	})
})
