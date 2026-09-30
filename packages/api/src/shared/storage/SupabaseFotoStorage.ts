import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { encodePath, expiracaoDoToken, tokenDaUrl } from './caminhoDoStorage'
import { type SignedUrl, validarChave } from './DocumentoStorage'
import { BUCKET_DE_FOTOS_PADRAO, FotoStorage } from './FotoStorage'
import type { StorageErrors } from './StorageErrors'

/**
 * O bucket público das fotos no Supabase Storage (`SUPABASE_BUCKET_EMPREENDIMENTOS`, padrão
 * `empreendimentos`, criado pela migration 0047). O envio sai assinado com a service role, como o do
 * `SupabaseDocumentoStorage`; a leitura é a rota `object/public`, que o Supabase serve sem token para
 * bucket público.
 *
 * O ambiente é lido no uso, e não no construtor, como no `SupabaseCopiaStorage`: a leitura do estoque
 * depende desta porta, e a API tem de nascer mesmo sem Supabase configurado.
 */
@injectable()
export class SupabaseFotoStorage extends FotoStorage {
	private get bucket(): string {
		return process.env.SUPABASE_BUCKET_EMPREENDIMENTOS ?? BUCKET_DE_FOTOS_PADRAO
	}

	private get baseUrl(): string {
		const url = process.env.SUPABASE_URL
		if (!url)
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { motivo: 'SUPABASE_URL não definida' })
		return `${url.replace(/\/+$/, '')}/storage/v1`
	}

	private get serviceRoleKey(): string {
		const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
		if (!chave)
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				motivo: 'SUPABASE_SERVICE_ROLE_KEY não definida',
			})
		return chave
	}

	async signedUploadUrl(path: string): Promise<SignedUrl> {
		validarChave(path)
		const rota = `/object/upload/sign/${this.bucket}/${encodePath(path)}`
		const chave = this.serviceRoleKey
		const resposta = await tryCatchAsync(() =>
			fetch(`${this.baseUrl}${rota}`, {
				method: 'POST',
				// O corpo vazio `{}` é obrigatório: com content-type json e sem corpo o storage devolve 400.
				headers: { apikey: chave, authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
				body: '{}',
			}),
		)
		const recebida = resposta.data
		if (!recebida)
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { path, causa: resposta.error })
		if (!recebida.ok) {
			const corpo = await tryCatchAsync(() => recebida.json() as Promise<{ message?: string }>)
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				path,
				status: recebida.status,
				message: corpo.data?.message,
			})
		}
		const { url } = (await recebida.json()) as { url: string }
		// A URL final sai do caminho que pedimos, não da resposta (ver `SupabaseDocumentoStorage.assinada`).
		const token = tokenDaUrl(url)
		return { url: `${this.baseUrl}${rota}?token=${token}`, expiresAt: expiracaoDoToken(token) }
	}

	urlPublica(path: string): string {
		validarChave(path)
		return `${this.baseUrl}/object/public/${this.bucket}/${encodePath(path)}`
	}
}
