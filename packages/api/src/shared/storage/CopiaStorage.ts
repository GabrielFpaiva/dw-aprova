import type { SignedUrl } from './DocumentoStorage'

/** Um item do bucket de cópias numa listagem de um nível: arquivo (com data) ou pasta (sem). */
export interface ItemDoBucketDeCopias {
	readonly nome: string
	readonly criadoEm: Date | null
}

/**
 * O bucket da cópia dos dados do titular (LGPD, entrega 2) — privado e **separado** do de
 * documentos: a cópia vive 7 dias e é apagada pela rotina, o original é guardado por tempo
 * indeterminado. Misturar os dois poria a rotina de apagar ao lado do que nunca pode sumir.
 *
 * Nada sai daqui por URL pública: só `urlAssinada`, de validade curta, gerada a cada envio. A URL
 * nunca é gravada em lugar nenhum.
 *
 * `subir` aceita stream para o `.zip` não ficar inteiro na memória — o `fetch` do Supabase sobe o
 * corpo conforme ele é produzido.
 */
/** Quantos caminhos a API de storage do Supabase aceita numa remoção só. */
export const REMOCAO_MAXIMA = 1000

export abstract class CopiaStorage {
	/** Devolve quantos bytes subiram, contados no caminho. */
	abstract subir(
		chave: string,
		corpo: ReadableStream<Uint8Array> | Uint8Array,
		contentType: string,
	): Promise<{ bytes: number }>

	abstract urlAssinada(chave: string, segundos: number): Promise<SignedUrl>

	/**
	 * Remove as chaves que existem; chave que já não está lá não é erro (a rotina pode repetir). No
	 * máximo `REMOCAO_MAXIMA` por chamada — é o teto da API de storage do Supabase; quem tem mais
	 * divide em lotes.
	 */
	abstract remover(chaves: readonly string[]): Promise<void>

	/** Um nível do bucket sob `prefixo` (terminado em `/`). A varredura de órfãos desce pasta por pasta. */
	abstract listar(prefixo: string): Promise<ItemDoBucketDeCopias[]>
}
