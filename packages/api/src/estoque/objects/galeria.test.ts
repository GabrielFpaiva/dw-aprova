import { describe, expect, it } from 'bun:test'
import { MockDocumentoStorage } from '@shared/storage'
import { assinarCapa } from './galeria'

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

		const capa = await assinarCapa(
			['negociacao/123/rg.pdf', 'galeria/ausente.jpg', 'galeria/capa.png', 'galeria/depois.png'],
			storage,
		)

		expect(capa).toContain('/galeria/capa.png')
		expect(storage.assinadas).toEqual(['galeria/ausente.jpg', 'galeria/capa.png'])
	})

	it('sem imagem que exista, null', async () => {
		expect(await assinarCapa([], new StorageQueConta())).toBeNull()
		expect(await assinarCapa(['galeria/ausente.jpg'], new StorageQueConta())).toBeNull()
	})
})
