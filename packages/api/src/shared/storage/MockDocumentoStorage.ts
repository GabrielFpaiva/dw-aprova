import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { DocumentoStorage, type SignedUrl, validarChave } from './DocumentoStorage'
import type { StorageErrors } from './StorageErrors'

/** As duas horas que o Supabase fixa para token de upload, repetidas aqui para o mock combinar. */
const VALIDADE_DO_ENVIO_EM_SEGUNDOS = 2 * 60 * 60

/**
 * Guarda o que foi enviado e devolve URL de mentira, para o usecase ser testado sem rede.
 *
 * `enviados` existe para o teste conseguir simular o arquivo que já está lá sem precisar
 * subir nada — assinar leitura de arquivo inexistente tem que falhar aqui do mesmo jeito
 * que falha no Supabase, senão o mock esconde o caso que a tela precisa tratar.
 */
@injectable()
export class MockDocumentoStorage extends DocumentoStorage {
	readonly enviados = new Set<string>()

	async signedUploadUrl(path: string): Promise<SignedUrl> {
		validarChave(path)

		this.enviados.add(path)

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

	async remove(path: string): Promise<void> {
		validarChave(path)

		if (!this.enviados.delete(path)) {
			throw new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { path })
		}
	}
}
