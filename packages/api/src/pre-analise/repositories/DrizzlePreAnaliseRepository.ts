import { PreAnalise } from '@pre-analise/entities'
import { db } from '@shared/db/drizzle'
import { preAnalise as tabela } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, count, eq, inArray, isNull } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { PreAnaliseRepository } from './PreAnaliseRepository'

type Row = typeof tabela.$inferSelect

const entidade = (row: Row): PreAnalise =>
	PreAnalise.restore({
		id: row.id,
		clienteId: row.clienteId,
		correspondenteId: row.correspondenteId,
		abertaEm: row.abertaEm,
		encerradaEm: row.encerradaEm,
		reaberturas: row.reaberturas,
	})

const linha = (pa: PreAnalise) => {
	const { id, clienteId, correspondenteId, abertaEm, encerradaEm, reaberturas } = pa.toProps()
	return { id, clienteId, correspondenteId, abertaEm, encerradaEm, reaberturas }
}

@injectable()
export class DrizzlePreAnaliseRepository extends PreAnaliseRepository {
	async findDoCliente(clienteId: string, tx?: Transaction): Promise<PreAnalise | null> {
		const [row] = await (tx ?? db).select().from(tabela).where(eq(tabela.clienteId, clienteId)).limit(1)
		return row ? entidade(row) : null
	}

	async findDoClienteForUpdate(clienteId: string, tx: Transaction): Promise<PreAnalise | null> {
		const [row] = await tx.select().from(tabela).where(eq(tabela.clienteId, clienteId)).limit(1).for('update')
		return row ? entidade(row) : null
	}

	async findByIdForUpdate(id: string, tx: Transaction): Promise<PreAnalise | null> {
		const [row] = await tx.select().from(tabela).where(eq(tabela.id, id)).limit(1).for('update')
		return row ? entidade(row) : null
	}

	async findAbertasDoCorrespondente(correspondenteId: string, tx?: Transaction): Promise<PreAnalise[]> {
		const rows = await (tx ?? db)
			.select()
			.from(tabela)
			.where(and(eq(tabela.correspondenteId, correspondenteId), isNull(tabela.encerradaEm)))
			.orderBy(asc(tabela.abertaEm), asc(tabela.id))
		return rows.map(entidade)
	}

	async contarAbertasPorCorrespondente(ids: string[], tx?: Transaction): Promise<Map<string, number>> {
		const carga = new Map(ids.map(id => [id, 0]))
		if (ids.length === 0) return carga
		const linhas = await (tx ?? db)
			.select({ correspondenteId: tabela.correspondenteId, total: count() })
			.from(tabela)
			.where(and(inArray(tabela.correspondenteId, ids), isNull(tabela.encerradaEm)))
			.groupBy(tabela.correspondenteId)
		for (const l of linhas) {
			if (l.correspondenteId) carga.set(l.correspondenteId, l.total)
		}
		return carga
	}

	/**
	 * Em dois passos, no molde do `transferirDaOrigem`: trava as abertas dele na ordem fixa, depois muda só as que
	 * seguem dele e abertas. A linha que outra escrita segura espera o commit dela; o `for update` relê e, se ela deixou
	 * de ser dele, fica de fora.
	 */
	async orfanarAbertasDe(correspondenteId: string, tx: Transaction): Promise<PreAnalise[]> {
		const dele = and(eq(tabela.correspondenteId, correspondenteId), isNull(tabela.encerradaEm))
		const travadas = await tx
			.select({ id: tabela.id })
			.from(tabela)
			.where(dele)
			.orderBy(asc(tabela.abertaEm), asc(tabela.id))
			.for('update')
		if (travadas.length === 0) return []
		const rows = await tx
			.update(tabela)
			.set({ correspondenteId: null })
			.where(
				and(
					inArray(
						tabela.id,
						travadas.map(t => t.id),
					),
					dele,
				),
			)
			.returning()
		const ordem = new Map(travadas.map((t, i) => [t.id, i]))
		return rows.sort((a, b) => (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0)).map(entidade)
	}

	async criarSeAusente(preAnalise: PreAnalise, tx: Transaction): Promise<boolean> {
		const gravadas = await tx
			.insert(tabela)
			.values(linha(preAnalise))
			.onConflictDoNothing({ target: tabela.clienteId })
			.returning({ id: tabela.id })
		return gravadas.length > 0
	}

	async save(preAnalise: PreAnalise, tx?: Transaction): Promise<void> {
		const valores = linha(preAnalise)
		await (tx ?? db)
			.insert(tabela)
			.values(valores)
			.onConflictDoUpdate({
				target: tabela.id,
				set: {
					correspondenteId: valores.correspondenteId,
					abertaEm: valores.abertaEm,
					encerradaEm: valores.encerradaEm,
					reaberturas: valores.reaberturas,
				},
			})
	}
}
