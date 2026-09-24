import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { decodeJwt } from 'jose'
import { injectable } from 'tsyringe-neo'
import { DocumentoStorage, type SignedUrl, validarChave } from './DocumentoStorage'
import { TETO_DE_ARQUIVO_BYTES, TETO_DE_ARQUIVO_MB } from './LimitesDocumento'
import type { StorageErrors } from './StorageErrors'

interface RespostaDeErro {
	code?: string
	statusCode?: string
	message?: string
}

/**
 * Codifica cada segmento e preserva as barras: o caminho é hierárquico
 * (`negociacao/<id>/rg.pdf`), então barra é estrutura e não caractere de nome.
 */
function encodePath(path: string): string {
	return path.split('/').map(encodeURIComponent).join('/')
}

function tokenDaUrl(urlRelativa: string): string {
	const token = new URL(urlRelativa, 'http://storage.local').searchParams.get('token')
	if (!token) {
		throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { motivo: 'URL assinada sem token' })
	}

	return token
}

/**
 * Lê o prazo do próprio token devolvido, em vez de repetir aqui a conta que o servidor fez.
 *
 * `decodeJwt` não confere assinatura, e não precisa: o token acabou de ser emitido pelo
 * storage a nosso pedido, e o que se quer dele é a data para mostrar na tela, não uma
 * decisão de acesso. Quem valida é o próprio storage, na hora em que a URL for usada.
 */
function expiracaoDoToken(token: string): Date {
	const { exp } = decodeJwt(token)
	if (!exp) {
		throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { motivo: 'token assinado sem exp' })
	}

	return new Date(exp * 1000)
}

@injectable()
export class SupabaseDocumentoStorage extends DocumentoStorage {
	private readonly baseUrl: string
	private readonly serviceRoleKey: string
	private readonly bucket: string

	constructor() {
		super()

		const url = process.env.SUPABASE_URL
		const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

		if (!url || !serviceRoleKey) {
			throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para acessar os documentos')
		}

		this.baseUrl = `${url.replace(/\/+$/, '')}/storage/v1`
		this.serviceRoleKey = serviceRoleKey
		this.bucket = process.env.SUPABASE_BUCKET_DOCUMENTOS ?? 'documentos'
	}

	/**
	 * `content-type: application/json` só quando há corpo. O storage recusa com 400 e
	 * "Body cannot be empty when content-type is set to 'application/json'" — o que fazia
	 * todo `remove` falhar como erro genérico, sem nunca chegar no `NoSuchKey` que ele
	 * devolve de verdade para arquivo inexistente.
	 */
	private async pedir(caminho: string, init: RequestInit): Promise<Response> {
		const resposta = await tryCatchAsync(() =>
			fetch(`${this.baseUrl}${caminho}`, {
				...init,
				headers: {
					apikey: this.serviceRoleKey,
					authorization: `Bearer ${this.serviceRoleKey}`,
					...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
					...init.headers,
				},
			}),
		)

		if (!resposta.data) {
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { causa: resposta.error })
		}

		return resposta.data
	}

	/**
	 * O storage responde 400 com `NoSuchKey` no corpo quando o objeto não existe, em vez de
	 * 404 no status. Ler só o status confundiria arquivo inexistente com requisição errada, e
	 * a tela mostraria "falha ao abrir" onde o certo é "documento não está mais aqui".
	 */
	private async erroDe(resposta: Response, path: string): Promise<BaseError<StorageErrors>> {
		const corpo = await tryCatchAsync(() => resposta.json() as Promise<RespostaDeErro>)
		const detalhe = corpo.data ?? {}

		if (resposta.status === 404 || detalhe.code === 'NoSuchKey' || detalhe.statusCode === '404') {
			return new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { path })
		}

		return new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
			path,
			status: resposta.status,
			message: detalhe.message,
		})
	}

	/**
	 * Monta a URL final a partir do caminho que pedimos, e não colando a que veio na resposta.
	 *
	 * O storage devolve o caminho **decodificado** — `comprovante de renda (março).pdf`, com
	 * espaço cru — e concatenar isso na base produz uma URL que o `fetch` recusa. Do corpo da
	 * resposta só o token interessa; o resto nós já sabemos.
	 */
	private assinada(rota: string, path: string, urlRelativa: string): SignedUrl {
		const token = tokenDaUrl(urlRelativa)

		return {
			url: `${this.baseUrl}${rota}/${this.bucket}/${encodePath(path)}?token=${token}`,
			expiresAt: expiracaoDoToken(token),
		}
	}

	async signedUploadUrl(path: string): Promise<SignedUrl> {
		validarChave(path)

		// O corpo vazio `{}` é obrigatório: com content-type json e sem corpo o storage devolve 400.
		const resposta = await this.pedir(`/object/upload/sign/${this.bucket}/${encodePath(path)}`, {
			method: 'POST',
			body: '{}',
		})

		if (!resposta.ok) throw await this.erroDe(resposta, path)

		const { url } = (await resposta.json()) as { url: string }

		return this.assinada('/object/upload/sign', path, url)
	}

	async signedDownloadUrl(path: string, expiresInSeconds: number): Promise<SignedUrl> {
		validarChave(path)

		const resposta = await this.pedir(`/object/sign/${this.bucket}/${encodePath(path)}`, {
			method: 'POST',
			body: JSON.stringify({ expiresIn: expiresInSeconds }),
		})

		if (!resposta.ok) throw await this.erroDe(resposta, path)

		const { signedURL } = (await resposta.json()) as { signedURL: string }

		return this.assinada('/object/sign', path, signedURL)
	}

	/**
	 * Busca o objeto direto, com a service role — e não uma URL assinada para o chamador
	 * buscar por fora. `BaixarDocumento` carimba os bytes no servidor antes de responder, e
	 * não há como carimbar o que o cliente baixa direto do storage.
	 */
	async metadados(path: string): Promise<{ tamanhoBytes: number; contentType: string }> {
		validarChave(path)
		const resposta = await this.pedir(`/object/info/authenticated/${this.bucket}/${encodePath(path)}`, {
			method: 'GET',
		})
		if (!resposta.ok) throw await this.erroDe(resposta, path)
		const info = (await resposta.json()) as { size?: number; content_type?: string }
		const tamanhoBytes = info.size
		const contentType = info.content_type?.split(';')[0]?.trim()
		if (
			typeof tamanhoBytes !== 'number' ||
			!Number.isSafeInteger(tamanhoBytes) ||
			tamanhoBytes < 0 ||
			!contentType
		) {
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { path, motivo: 'metadados inválidos' })
		}
		return { tamanhoBytes, contentType }
	}

	async baixar(path: string): Promise<{ bytes: Uint8Array; contentType: string }> {
		validarChave(path)

		const resposta = await this.pedir(`/object/${this.bucket}/${encodePath(path)}`, {
			method: 'GET',
		})

		if (!resposta.ok) throw await this.erroDe(resposta, path)

		// Limita pelo teto, não pelo limite da G05: baixar o limite depois não pode deixar ilegível o que
		// entrou quando ele era maior. O teto também barra objeto antigo de bucket nunca atualizado.
		const reader = resposta.body?.getReader()
		if (!reader) throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { path })
		const partes: Uint8Array[] = []
		let total = 0
		try {
			while (true) {
				const { done, value } = await reader.read()
				if (done) break
				total += value.byteLength
				if (total > TETO_DE_ARQUIVO_BYTES) {
					await reader.cancel()
					throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
						path,
						motivo: `arquivo acima de ${TETO_DE_ARQUIVO_MB} MiB`,
					})
				}
				partes.push(value)
			}
		} finally {
			reader.releaseLock()
		}
		const bytes = new Uint8Array(total)
		let offset = 0
		for (const parte of partes) {
			bytes.set(parte, offset)
			offset += parte.byteLength
		}
		const contentType = resposta.headers.get('content-type') ?? 'application/octet-stream'

		return { bytes, contentType }
	}

	async remove(path: string): Promise<void> {
		validarChave(path)

		const resposta = await this.pedir(`/object/${this.bucket}/${encodePath(path)}`, {
			method: 'DELETE',
		})

		if (!resposta.ok) throw await this.erroDe(resposta, path)
	}
}
