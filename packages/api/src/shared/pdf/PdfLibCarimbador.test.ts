import { describe, expect, it } from 'bun:test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { PdfLibCarimbador } from './PdfLibCarimbador'

const MARCA = {
	nome: 'Rodrigo Caldas',
	papel: 'CORRESPONDENTE',
	em: new Date('2026-09-03T12:51:00Z'),
	registroId: '8f14e45f-ceea-467e-9b83-cf3a2e2f2b2f',
}

async function pdfDeUmaPagina(texto: string): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	const pagina = doc.addPage([595, 842])
	const fonte = await doc.embedFont(StandardFonts.Helvetica)
	pagina.drawText(texto, { x: 50, y: 700, size: 12, font: fonte })
	return doc.save()
}

/** 1x1 PNG transparente, o menor arquivo de imagem válido que existe. */
const PNG_1X1 = Uint8Array.from(
	atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
	c => c.charCodeAt(0),
)

/** 1x1 JPEG, para o teste do apelido `image/jpg` que navegador de celular manda. */
const JPEG_1X1 = Uint8Array.from(
	atob(
		'/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=',
	),
	c => c.charCodeAt(0),
)

describe('PdfLibCarimbador', () => {
	it('carimba o PDF sem destruir o que já estava nele', async () => {
		const original = await pdfDeUmaPagina('Comprovante de residência')
		const carimbado = await new PdfLibCarimbador().carimbar(original, 'application/pdf', MARCA)

		const lido = await PDFDocument.load(carimbado)
		expect(lido.getPageCount()).toBe(1)
		expect(carimbado.byteLength).toBeGreaterThan(original.byteLength)
	})

	it('carimba todas as páginas, não só a primeira', async () => {
		const doc = await PDFDocument.create()
		doc.addPage([595, 842])
		doc.addPage([595, 842])
		const carimbado = await new PdfLibCarimbador().carimbar(await doc.save(), 'application/pdf', MARCA)

		expect((await PDFDocument.load(carimbado)).getPageCount()).toBe(2)
	})

	/**
	 * Foto de documento tirada no celular é o arquivo mais comum vindo do WhatsApp. Deixá-la
	 * sair crua abriria o buraco exatamente onde ele mais acontece — e o correspondente manda
	 * PDF à Caixa de qualquer jeito.
	 */
	it('imagem vira PDF de uma página, carimbada', async () => {
		const carimbado = await new PdfLibCarimbador().carimbar(PNG_1X1, 'image/png', MARCA)

		const lido = await PDFDocument.load(carimbado)
		expect(lido.getPageCount()).toBe(1)
	})

	/**
	 * `image/jpg` não é o MIME type correto — mas navegador de celular e cliente de upload
	 * antigo mandam assim, e recusar no download um tipo que já foi aceito no upload pareceria
	 * arquivo corrompido para o correspondente.
	 */
	it('trata image/jpg como apelido de image/jpeg em vez de recusar', async () => {
		const carimbado = await new PdfLibCarimbador().carimbar(JPEG_1X1, 'image/jpg', MARCA)

		const lido = await PDFDocument.load(carimbado)
		expect(lido.getPageCount()).toBe(1)
	})

	it('recusa o que não sabe carimbar em vez de devolver o arquivo cru', async () => {
		const promessa = new PdfLibCarimbador().carimbar(PNG_1X1, 'application/zip', MARCA)
		await expect(promessa).rejects.toThrow()
	})
})
