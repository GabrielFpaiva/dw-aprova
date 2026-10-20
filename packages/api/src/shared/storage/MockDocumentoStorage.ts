import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { DocumentoStorage, type SignedUrl, validarChave } from './DocumentoStorage'
import type { StorageErrors } from './StorageErrors'

/** As duas horas que o Supabase fixa para token de upload, repetidas aqui para o mock combinar. */
const VALIDADE_DO_ENVIO_EM_SEGUNDOS = 2 * 60 * 60

/** O que o mock guarda por chave: o conteúdo é o que `baixar` devolve, sem storage de verdade. */
export interface ArquivoEnviado {
	readonly bytes: Uint8Array
	readonly contentType: string
}

/**
 * Guarda o que foi enviado e devolve URL de mentira, para o usecase ser testado sem rede.
 *
 * `enviados` existe para o teste conseguir simular o arquivo que já está lá sem precisar
 * subir nada — assinar leitura de arquivo inexistente tem que falhar aqui do mesmo jeito
 * que falha no Supabase, senão o mock esconde o caso que a tela precisa tratar. É `Map`, e
 * não `Set`, desde que `baixar` existe: sem conteúdo guardado não haveria o que devolver.
 */
@injectable()
export class MockDocumentoStorage extends DocumentoStorage {
	readonly enviados = new Map<string, ArquivoEnviado>()

	async signedUploadUrl(path: string): Promise<SignedUrl> {
		validarChave(path)

		return {
			url: `https://storage.local/upload/${path}?token=falso`,
			expiresAt: new Date(Date.now() + VALIDADE_DO_ENVIO_EM_SEGUNDOS * 1000),
		}
	}

	async signedDownloadUrl(path: string, expiresInSeconds: number): Promise<SignedUrl> {
		validarChave(path)

		if (!this.enviados.has(path)) {
			throw new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { path })
		}

		return {
			url: `https://storage.local/download/${path}?token=falso`,
			expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
		}
	}

	async metadados(path: string): Promise<{ tamanhoBytes: number; contentType: string }> {
		const arquivo = await this.baixar(path)
		return { tamanhoBytes: arquivo.bytes.byteLength, contentType: arquivo.contentType }
	}

	async baixar(path: string): Promise<{ bytes: Uint8Array; contentType: string }> {
		validarChave(path)

		const arquivo = this.enviados.get(path)
		if (!arquivo) {
			throw new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { path })
		}

		return arquivo
	}

	/** Com `falharAoEnviar`, o próximo `enviar` lança esse erro: é como o teste simula o storage recusando. */
	falharAoEnviar: BaseError<StorageErrors> | null = null

	async enviar(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
		validarChave(path)
		if (this.falharAoEnviar) throw this.falharAoEnviar
		if (this.enviados.has(path)) {
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				path,
				status: 409,
				message: 'Duplicate',
			})
		}
		this.enviados.set(path, { bytes, contentType })
	}

	async remove(path: string): Promise<void> {
		validarChave(path)

		if (!this.enviados.delete(path)) {
			throw new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { path })
		}
	}
}
