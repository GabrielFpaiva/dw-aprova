import type { DomainErrors } from '@identidade/errors'
import { BaseError } from '@shared/types/BaseError'
import { PDFDocument } from 'pdf-lib'

const ehPng = (b: Uint8Array) =>
	b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
/** A frente e, quando houver, o verso: as fotos do documento que o app tirou. */
export interface ImagensDoDocumento {
	readonly frente: Uint8Array
	readonly verso: Uint8Array | null
}

const ehJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

/**
 * O `RG_CPF` da primeira leva é um arquivo só (spec, R9): a frente e, quando houver, o verso, uma página cada, no
 * tamanho da imagem. Formato que não seja PNG nem JPEG é recusado (o `pdf-lib` só embute os dois).
 */
export async function montarPdfDoDocumento({ frente, verso }: ImagensDoDocumento): Promise<Uint8Array> {
	const pdf = await PDFDocument.create()
	for (const bytes of verso ? [frente, verso] : [frente]) {
		const imagem = ehPng(bytes) ? await pdf.embedPng(bytes) : ehJpeg(bytes) ? await pdf.embedJpg(bytes) : null
		if (!imagem) throw new BaseError<DomainErrors>('IMAGEM_DO_DOCUMENTO_INVALIDA')
		const pagina = pdf.addPage([imagem.width, imagem.height])
		pagina.drawImage(imagem, { x: 0, y: 0, width: imagem.width, height: imagem.height })
	}
	return pdf.save()
}
