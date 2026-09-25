import type { DocumentoStorage } from '@shared/storage'
import { validarChave } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { z } from 'zod'

/** Chave de imagem da galeria no bucket privado. Qualquer outra chave nunca é assinada. */
export const galeriaKey = z
	.string()
	.min(1)
	.regex(/^galeria\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|avif)$/)
	.refine(
		value => {
			try {
				validarChave(value)
				return true
			} catch {
				return false
			}
		},
		{ message: 'chave de galeria inválida' },
	)

export const chavesDaGaleria = (galeria: string[]) =>
	galeria.filter(path => galeriaKey.safeParse(path).success)

/** URLs assinadas das imagens da galeria, na ordem dela; imagem que sumiu do storage é pulada. */
export async function assinarGaleria(galeria: string[], storage: DocumentoStorage): Promise<string[]> {
	const urls = await Promise.all(
		chavesDaGaleria(galeria).map(async path => {
			try {
				return (await storage.signedDownloadUrl(path, 3600)).url
			} catch (error) {
				if (error instanceof BaseError && error.code === 'ARQUIVO_NAO_ENCONTRADO') return null
				throw error
			}
		}),
	)
	return urls.filter((url): url is string => url !== null)
}
