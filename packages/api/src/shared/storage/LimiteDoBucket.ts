import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { BUCKET_DE_FOTOS_PADRAO } from './FotoStorage'
import type { StorageErrors } from './StorageErrors'

/**
 * O `file_size_limit` dos buckets que recebem upload direto do navegador pela URL assinada: o de
 * documentos e, desde a task 74, o das fotos do empreendimento. A G05 muda o limite e este port leva
 * o valor aos buckets **na mesma transação** da regra: se o bucket falhar, a regra não muda (spec
 * `2026-09-24-limite-de-arquivo-editavel-design.md`).
 */
export abstract class LimiteDoBucket {
	abstract aplicar(bytes: number, tx: Transaction): Promise<void>
}

/**
 * `UPDATE storage.buckets`, como a migration 0011 já fazia com a mesma conexão (`postgres`). Sem o
 * schema `storage` — Postgres de teste sem Supabase — o `UPDATE` é pulado, também como na 0011: aí o
 * limite só vale pela checagem do usecase. Em todo ambiente real o schema existe, e aí o `UPDATE` tem de
 * atingir o bucket de documentos **e** o bucket público das fotos do empreendimento (task 74): o
 * `IniciarEnvioDaGaleria` recusa acima do mesmo limite, e o bucket tem de recusar igual, senão a URL
 * assinada de envio aceitaria a foto maior que o pedido declarou. Faltando um dos dois, falha e a regra
 * volta junto.
 */
@injectable()
export class DrizzleLimiteDoBucket extends LimiteDoBucket {
	private readonly documentos = process.env.SUPABASE_BUCKET_DOCUMENTOS ?? 'documentos'
	private readonly fotos = process.env.SUPABASE_BUCKET_EMPREENDIMENTOS ?? BUCKET_DE_FOTOS_PADRAO

	async aplicar(bytes: number, tx: Transaction): Promise<void> {
		const existe = await tx.execute<{ existe: boolean }>(
			sql`select to_regclass('storage.buckets') is not null as existe`,
		)
		if (!existe.rows[0]?.existe) return
		const atualizados = await tx.execute<{ id: string }>(
			sql`update storage.buckets set file_size_limit = ${bytes} where id in (${this.documentos}, ${this.fotos}) returning id`,
		)
		const ids = new Set(atualizados.rows.map(r => r.id))
		if (!ids.has(this.documentos)) {
			throw new BaseError<StorageErrors>('BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO', { bucket: this.documentos })
		}
		if (!ids.has(this.fotos)) {
			throw new BaseError<StorageErrors>('BUCKET_DE_FOTOS_NAO_ENCONTRADO', { bucket: this.fotos })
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
