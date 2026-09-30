import type { DocumentoStorage, FotoStorage } from '@shared/storage'
import { validarChave } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { z } from 'zod'

/**
 * Prefixo da foto no bucket público `empreendimentos` (task 74). Foto com este prefixo sai por URL
 * pública; a antiga, `galeria/…`, mora no bucket privado de documentos e segue assinada. As duas
 * convivem na mesma galeria: não há cópia de uma para a outra (spec da task 74, "Leitura dupla").
 */
export const PREFIXO_DA_FOTO = 'fotos/'
const PREFIXO_ANTIGO = 'galeria/'

/**
 * Chave de imagem da galeria: a foto do bucket público ou a antiga do privado. Qualquer outra chave
 * nunca é assinada nem vira URL.
 */
export const galeriaKey = z
	.string()
	.min(1)
	.regex(/^(?:fotos|galeria)\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|avif)$/)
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

export const ehFotoPublica = (path: string) =>
	path.startsWith(PREFIXO_DA_FOTO) && galeriaKey.safeParse(path).success

/** Os dois buckets de onde a galeria lê: o público das fotos e, para a foto antiga, o de documentos. */
export interface StoragesDaGaleria {
	readonly documentos: DocumentoStorage
	readonly fotos: FotoStorage
}

/**
 * A URL da imagem: pública, para a foto nova, sem ir ao storage; assinada por 1 h, para a antiga.
 * `null` se a antiga sumiu do storage. A pública não confere existência — é só um endereço.
 */
async function urlDaImagem(path: string, { documentos, fotos }: StoragesDaGaleria): Promise<string | null> {
	if (ehFotoPublica(path)) return fotos.urlPublica(path)
	if (!path.startsWith(PREFIXO_ANTIGO)) return null
	try {
		return (await documentos.signedDownloadUrl(path, 3600)).url
	} catch (error) {
		if (error instanceof BaseError && error.code === 'ARQUIVO_NAO_ENCONTRADO') return null
		throw error
	}
}

/** URLs das imagens da galeria, na ordem dela; imagem antiga que sumiu do storage é pulada. */
export async function urlsDaGaleria(galeria: string[], storages: StoragesDaGaleria): Promise<string[]> {
	const urls = await Promise.all(chavesDaGaleria(galeria).map(path => urlDaImagem(path, storages)))
	return urls.filter((url): url is string => url !== null)
}

/**
 * A capa: a primeira imagem da galeria que existe. Resolve uma por vez e para na primeira, então uma
 * leitura com muitos empreendimentos não assina a galeria inteira de cada um, e um erro numa imagem
 * depois da capa não derruba a leitura. Foto pública é capa na hora, sem ir ao storage.
 */
export async function capaDaGaleria(galeria: string[], storages: StoragesDaGaleria): Promise<string | null> {
	for (const path of chavesDaGaleria(galeria)) {
		const url = await urlDaImagem(path, storages)
		if (url) return url
	}
	return null
}

/**
 * Só as fotos do bucket público, na ordem da galeria. É a leitura da vitrine anônima da landing:
 * ela não assina nada do bucket privado, nem vai ao storage a cada visita.
 */
export function urlsPublicasDaGaleria(galeria: string[], fotos: FotoStorage): string[] {
	return galeria.filter(ehFotoPublica).map(path => fotos.urlPublica(path))
}
