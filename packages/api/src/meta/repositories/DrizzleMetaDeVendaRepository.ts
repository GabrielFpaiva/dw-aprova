import { MetaDeVenda } from '@meta/entities'
import type { Mes } from '@meta/objects'
import { db } from '@shared/db/drizzle'
import { metaDeVenda } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { MetaDeVendaRepository } from './MetaDeVendaRepository'

@injectable()
export class DrizzleMetaDeVendaRepository extends MetaDeVendaRepository {
	async doCorretorNoMes(
		corretorId: string,
		mes: Mes,
		tx?: Transaction,
		travar = false,
	): Promise<MetaDeVenda | null> {
		const consulta = (tx ?? db)
			.select()
			.from(metaDeVenda)
			.where(and(eq(metaDeVenda.corretorId, corretorId), eq(metaDeVenda.mes, mes.texto)))
		const [linha] = travar ? await consulta.for('update') : await consulta
		return linha ? MetaDeVenda.restore(linha) : null
	}

	async inserir(meta: MetaDeVenda, tx?: Transaction): Promise<boolean> {
		const gravadas = await (tx ?? db)
			.insert(metaDeVenda)
			.values({
				id: meta.id.value,
				corretorId: meta.corretorId.value,
				mes: meta.mes.texto,
				quantidade: meta.quantidade,
				definidaPor: meta.definidaPor.value,
				definidaEm: meta.definidaEm,
			})
			.onConflictDoNothing({ target: [metaDeVenda.corretorId, metaDeVenda.mes] })
			.returning({ id: metaDeVenda.id })
		return gravadas.length > 0
	}

	async atualizar(meta: MetaDeVenda, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(metaDeVenda)
			.set({
				quantidade: meta.quantidade,
				definidaPor: meta.definidaPor.value,
				definidaEm: meta.definidaEm,
			})
			.where(eq(metaDeVenda.id, meta.id.value))
	}

	async remover(meta: MetaDeVenda, tx?: Transaction): Promise<void> {
		await (tx ?? db).delete(metaDeVenda).where(eq(metaDeVenda.id, meta.id.value))
	}
}
