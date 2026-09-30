import { injectable } from 'tsyringe-neo'
import { type SignedUrl, validarChave } from './DocumentoStorage'
import { BUCKET_DE_FOTOS_PADRAO, FotoStorage } from './FotoStorage'

/** As duas horas que o Supabase fixa para token de upload, como no `MockDocumentoStorage`. */
const VALIDADE_DO_ENVIO_EM_SEGUNDOS = 2 * 60 * 60

/** O bucket de fotos sem rede: a URL pública é determinística, como a do Supabase. */
@injectable()
export class MockFotoStorage extends FotoStorage {
	async signedUploadUrl(path: string): Promise<SignedUrl> {
		validarChave(path)
		return {
			url: `https://storage.local/upload/${BUCKET_DE_FOTOS_PADRAO}/${path}?token=falso`,
			expiresAt: new Date(Date.now() + VALIDADE_DO_ENVIO_EM_SEGUNDOS * 1000),
		}
	}

	urlPublica(path: string): string {
		validarChave(path)
		return `https://storage.local/public/${BUCKET_DE_FOTOS_PADRAO}/${path}`
	}
}
