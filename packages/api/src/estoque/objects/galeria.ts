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

/** A URL assinada da imagem, ou `null` se ela sumiu do storage. */
async function assinar(path: string, storage: DocumentoStorage): Promise<string | null> {
	try {
		return (await storage.signedDownloadUrl(path, 3600)).url
	} catch (error) {
		if (error instanceof BaseError && error.code === 'ARQUIVO_NAO_ENCONTRADO') return null
		throw error
	}
}

/** URLs assinadas das imagens da galeria, na ordem dela; imagem que sumiu do storage é pulada. */
export async function assinarGaleria(galeria: string[], storage: DocumentoStorage): Promise<string[]> {
	const urls = await Promise.all(chavesDaGaleria(galeria).map(path => assinar(path, storage)))
	return urls.filter((url): url is string => url !== null)
}

/**
 * A capa: a primeira imagem da galeria que existe, assinada. Assina uma por vez e para na
 * primeira que existir, então uma leitura com muitos empreendimentos não assina a galeria inteira
 * de cada um, e um erro numa imagem depois da capa não derruba a leitura.
 */
export async function assinarCapa(galeria: string[], storage: DocumentoStorage): Promise<string | null> {
	for (const path of chavesDaGaleria(galeria)) {
		const url = await assinar(path, storage)
		if (url) return url
	}
	return null
}
