import { z } from 'zod'

export const TAMANHO_MAXIMO_DOCUMENTO = 10 * 1024 * 1024
export const CONTENT_TYPES_DOCUMENTO = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'] as const

export const ArquivoDocumentoSchema = z.object({
	nomeArquivo: z.string().min(1),
	contentType: z.enum(CONTENT_TYPES_DOCUMENTO),
	tamanhoBytes: z.number().int().positive().max(TAMANHO_MAXIMO_DOCUMENTO),
})
