import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { CopiaStorage, type ItemDoBucketDeCopias } from './CopiaStorage'
import { encodePath, expiracaoDoToken, tokenDaUrl } from './caminhoDoStorage'
import { type SignedUrl, validarChave } from './DocumentoStorage'
import type { StorageErrors } from './StorageErrors'

/** Conta os bytes que passam, sem guardar nenhum: é o que `subir` devolve do `.zip` em stream. */
function contador(): { passagem: TransformStream<Uint8Array, Uint8Array>; total: () => number } {
	let total = 0
	return {
		passagem: new TransformStream({
			transform(pedaco, controle) {
				total += pedaco.byteLength
				controle.enqueue(pedaco)
			},
		}),
		total: () => total,
	}
}

/**
 * O bucket de cópias no Supabase Storage (`SUPABASE_BUCKET_COPIAS`, padrão `copias-titular`),
 * pelo mesmo caminho do `SupabaseDocumentoStorage`: `fetch` direto na API de storage com a service
 * role. O `.zip` sobe como stream, com `duplex: 'half'`, e nunca fica inteiro na memória.
 *
 * Sem Supabase nesta máquina, este adaptador entra na lista de ambiente dos testes; a lógica que o
 * usa é coberta pela porta e pelo `MockCopiaStorage`.
 */
@injectable()
export class SupabaseCopiaStorage extends CopiaStorage {
	private readonly bucket = process.env.SUPABASE_BUCKET_COPIAS ?? 'copias-titular'

	/**
	 * Lido no uso, e não no construtor: a rotina diária depende deste adaptador (expira as cópias),
	 * e ela tem de nascer e rodar o resto mesmo sem Supabase configurado — cada cópia falha e conta
	 * como falha, como o resumo sem Resend fica para a próxima rodada.
	 */
	private get acesso(): { baseUrl: string; serviceRoleKey: string } {
		const url = process.env.SUPABASE_URL
		const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
		if (!url || !serviceRoleKey) {
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				motivo: 'SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY não definidos',
			})
		}
		return { baseUrl: `${url.replace(/\/+$/, '')}/storage/v1`, serviceRoleKey }
	}

	private get baseUrl(): string {
		return this.acesso.baseUrl
	}

	private async pedir(caminho: string, init: RequestInit & { duplex?: 'half' }): Promise<Response> {
		const { baseUrl, serviceRoleKey } = this.acesso
		const resposta = await tryCatchAsync(() =>
			fetch(`${baseUrl}${caminho}`, {
				...init,
				headers: {
					apikey: serviceRoleKey,
					authorization: `Bearer ${serviceRoleKey}`,
					...init.headers,
				},
			}),
		)
		if (!resposta.data) {
			/**
			 * O corpo em stream pode falhar do nosso lado — o zip passou do teto e o montador
			 * errou o stream com `COPIA_GRANDE_DEMAIS`. Esse erro tem de chegar à tela como ele é;
			 * embrulhado aqui, viraria uma falha genérica de armazenamento.
			 */
			const erro = resposta.error as { cause?: unknown } | undefined
			if (erro instanceof BaseError) throw erro
			if (erro?.cause instanceof BaseError) throw erro.cause
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { causa: resposta.error })
		}
		return resposta.data
	}

	private async falha(resposta: Response, chave: string): Promise<BaseError<StorageErrors>> {
		const corpo = await tryCatchAsync(() => resposta.json() as Promise<{ code?: string; message?: string }>)
		if (resposta.status === 404 || corpo.data?.code === 'NoSuchKey') {
			return new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { chave })
		}
		return new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
			chave,
			status: resposta.status,
			message: corpo.data?.message,
		})
	}

	async subir(chave: string, corpo: ReadableStream<Uint8Array> | Uint8Array, contentType: string) {
		validarChave(chave)
		const { passagem, total } = contador()
		const fluxo = corpo instanceof Uint8Array ? new Blob([corpo]).stream() : corpo
		const resposta = await this.pedir(`/object/${this.bucket}/${encodePath(chave)}`, {
			method: 'POST',
			headers: { 'content-type': contentType, 'x-upsert': 'false' },
			body: fluxo.pipeThrough(passagem),
			duplex: 'half',
		})
		if (!resposta.ok) throw await this.falha(resposta, chave)
		return { bytes: total() }
	}

	async urlAssinada(chave: string, segundos: number): Promise<SignedUrl> {
		validarChave(chave)
		const resposta = await this.pedir(`/object/sign/${this.bucket}/${encodePath(chave)}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ expiresIn: segundos }),
		})
		if (!resposta.ok) throw await this.falha(resposta, chave)
		const { signedURL } = (await resposta.json()) as { signedURL: string }
		const token = tokenDaUrl(signedURL)
		return {
			url: `${this.baseUrl}/object/sign/${this.bucket}/${encodePath(chave)}?token=${token}`,
			expiresAt: expiracaoDoToken(token),
		}
	}

	async remover(chaves: readonly string[]): Promise<void> {
		if (chaves.length === 0) return
		for (const chave of chaves) validarChave(chave)
		const resposta = await this.pedir(`/object/${this.bucket}`, {
			method: 'DELETE',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ prefixes: chaves }),
		})
		if (!resposta.ok) throw await this.falha(resposta, chaves.join(','))
	}

	/**
	 * Página por página: a API de storage devolve no máximo `POR_PAGINA` itens por chamada, e parar
	 * na primeira deixaria a varredura cega para o que vem depois do milésimo pedido.
	 */
	async listar(prefixo: string): Promise<ItemDoBucketDeCopias[]> {
		const POR_PAGINA = 1000
		const todos: ItemDoBucketDeCopias[] = []
		for (let offset = 0; ; offset += POR_PAGINA) {
			const resposta = await this.pedir(`/object/list/${this.bucket}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ prefix: prefixo, limit: POR_PAGINA, offset }),
			})
			if (!resposta.ok) throw await this.falha(resposta, prefixo)
			const itens = (await resposta.json()) as { name: string; created_at: string | null }[]
			for (const i of itens)
				todos.push({ nome: i.name, criadoEm: i.created_at ? new Date(i.created_at) : null })
			if (itens.length < POR_PAGINA) return todos
		}
	}
}
