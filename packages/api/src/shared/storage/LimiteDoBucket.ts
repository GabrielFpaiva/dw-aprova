import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import type { StorageErrors } from './StorageErrors'

/**
 * O `file_size_limit` do bucket de documentos, que é quem barra o upload direto do navegador pela
 * URL assinada. A G05 muda o limite e este port leva o valor ao bucket **na mesma transação** da
 * regra: se o bucket falhar, a regra não muda (spec `2026-09-24-limite-de-arquivo-editavel-design.md`).
 */
export abstract class LimiteDoBucket {
	abstract aplicar(bytes: number, tx: Transaction): Promise<void>
}

/**
 * `UPDATE storage.buckets`, como a migration 0011 já fazia com a mesma conexão (`postgres`). Sem o
 * schema `storage` — Postgres de teste sem Supabase — o `UPDATE` é pulado, também como na 0011: aí o
 * limite só vale pela checagem do usecase. Em todo ambiente real o schema existe, e aí o `UPDATE` tem de
 * atingir exatamente o bucket de documentos — senão `BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO`.
 */
@injectable()
export class DrizzleLimiteDoBucket extends LimiteDoBucket {
	private readonly bucket = process.env.SUPABASE_BUCKET_DOCUMENTOS ?? 'documentos'

	async aplicar(bytes: number, tx: Transaction): Promise<void> {
		const existe = await tx.execute<{ existe: boolean }>(
			sql`select to_regclass('storage.buckets') is not null as existe`,
		)
		if (!existe.rows[0]?.existe) return
		const atualizado = await tx.execute(
			sql`update storage.buckets set file_size_limit = ${bytes} where id = ${this.bucket}`,
		)
		/** Com o schema lá e o bucket não, o limite não chegaria a quem barra o upload: falha, e a regra volta. */
		if (atualizado.rowCount !== 1) {
			throw new BaseError<StorageErrors>('BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO', { bucket: this.bucket })
		}
	}
}

/** Guarda cada chamada; com `falhar`, lança — é como o teste prova que a regra volta junto. */
@injectable()
export class MockLimiteDoBucket extends LimiteDoBucket {
	readonly aplicados: { bytes: number; tx: Transaction }[] = []
	falhar = false

	async aplicar(bytes: number, tx: Transaction): Promise<void> {
		if (this.falhar) throw new Error('bucket indisponível')
		this.aplicados.push({ bytes, tx })
	}
}
