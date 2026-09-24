import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { CopiaStorage, type ItemDoBucketDeCopias, REMOCAO_MAXIMA } from './CopiaStorage'
import { type SignedUrl, validarChave } from './DocumentoStorage'
import type { StorageErrors } from './StorageErrors'

export interface CopiaGuardada {
	readonly bytes: Uint8Array
	readonly contentType: string
	readonly criadoEm: Date
}

async function juntar(corpo: ReadableStream<Uint8Array> | Uint8Array): Promise<Uint8Array> {
	if (corpo instanceof Uint8Array) return corpo
	return new Uint8Array(await new Response(corpo).arrayBuffer())
}

/**
 * O bucket de cópias em memória, para os usecases serem testados sem rede. `guardadas` fica
 * exposto para o teste conferir o que subiu e simular o que já está lá (inclusive órfão antigo).
 */
@injectable()
export class MockCopiaStorage extends CopiaStorage {
	readonly guardadas = new Map<string, CopiaGuardada>()
	/** Liga para simular o Supabase recusando o envio — o usecase tem de limpar o que já subiu. */
	falharAoSubir: string | null = null
	/** Liga para simular o Supabase recusando a remoção — o que sobra fica para a varredura de órfãos. */
	falharAoRemover = false
	/** O tamanho de cada lote removido, para o teste ver que ninguém passou do teto. */
	readonly removidas: number[] = []

	async subir(chave: string, corpo: ReadableStream<Uint8Array> | Uint8Array, contentType: string) {
		validarChave(chave)
		const bytes = await juntar(corpo)
		if (this.falharAoSubir && chave.endsWith(this.falharAoSubir)) {
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { chave })
		}
		this.guardadas.set(chave, { bytes, contentType, criadoEm: new Date() })
		return { bytes: bytes.byteLength }
	}

	async urlAssinada(chave: string, segundos: number): Promise<SignedUrl> {
		validarChave(chave)
		if (!this.guardadas.has(chave)) throw new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { chave })
		return {
			url: `https://storage.local/copias/${chave}?token=${crypto.randomUUID()}`,
			expiresAt: new Date(Date.now() + segundos * 1000),
		}
	}

	async remover(chaves: readonly string[]): Promise<void> {
		if (this.falharAoRemover)
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { chaves: chaves.length })
		// O teto do Supabase, repetido aqui: sem ele o mock aceitaria a remoção que o storage recusa.
		if (chaves.length > REMOCAO_MAXIMA) {
			throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				chaves: chaves.length,
				maximo: REMOCAO_MAXIMA,
			})
		}
		this.removidas.push(chaves.length)
		for (const chave of chaves) this.guardadas.delete(chave)
	}

	async listar(prefixo: string): Promise<ItemDoBucketDeCopias[]> {
		const nivel = new Map<string, Date | null>()
		for (const [chave, guardada] of this.guardadas) {
			if (!chave.startsWith(prefixo)) continue
			const resto = chave.slice(prefixo.length)
			const barra = resto.indexOf('/')
			if (barra === -1) nivel.set(resto, guardada.criadoEm)
			else nivel.set(resto.slice(0, barra), null)
		}
		return [...nivel].map(([nome, criadoEm]) => ({ nome, criadoEm }))
	}
}
