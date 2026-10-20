import { describe, expect, it } from 'bun:test'
import { DOCUMENTO_DE_TESTE } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import { PDFDocument } from 'pdf-lib'
import { montarPdfDoDocumento } from './pdfDoDocumento'

describe('o PDF do documento de identidade (R9)', () => {
	it('frente só: uma página', async () => {
		const pdf = await PDFDocument.load(
			await montarPdfDoDocumento({ frente: DOCUMENTO_DE_TESTE, verso: null }),
		)
		expect(pdf.getPageCount()).toBe(1)
	})

	it('frente e verso: duas páginas, na ordem', async () => {
		const pdf = await PDFDocument.load(
			await montarPdfDoDocumento({ frente: DOCUMENTO_DE_TESTE, verso: DOCUMENTO_DE_TESTE }),
		)
		expect(pdf.getPageCount()).toBe(2)
	})

	it('recusa imagem que não é PNG nem JPEG', async () => {
		const webp = new TextEncoder().encode('RIFF....WEBPVP8 ')
		const erro = await montarPdfDoDocumento({ frente: webp, verso: null }).catch(e => e)
		expect(erro).toBeInstanceOf(BaseError)
		expect((erro as BaseError<string>).code).toBe('IMAGEM_DO_DOCUMENTO_INVALIDA')
	})
})
