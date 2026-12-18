import { EnvioDoLead } from '@lead/entities'
import { db } from '@shared/db/drizzle'
import { envioDeLead } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { desc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { EnvioDoLeadRepository } from './EnvioDoLeadRepository'

type Row = typeof envioDeLead.$inferSelect

const toEntity = (row: Row): EnvioDoLead =>
	EnvioDoLead.restore({
		id: row.id,
		leadId: row.leadId,
		corretorId: row.corretorId,
		enviadoPor: row.enviadoPor,
		enviadaEm: row.enviadaEm,
		expiraEm: row.expiraEm,
		aceitaEm: row.aceitaEm,
		recusadaEm: row.recusadaEm,
	})

@injectable()
export class DrizzleEnvioDoLeadRepository extends EnvioDoLeadRepository {
	async insert(envio: EnvioDoLead, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(envioDeLead).values({
			id: envio.id.value,
			leadId: envio.leadId.value,
			corretorId: envio.corretorId.value,
			enviadoPor: envio.enviadoPor?.value ?? null,
			enviadaEm: envio.enviadaEm,
			expiraEm: envio.expiraEm,
			aceitaEm: envio.aceitaEm,
			recusadaEm: envio.recusadaEm,
		})
	}

	async save(envio: EnvioDoLead, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(envioDeLead)
			.set({ aceitaEm: envio.aceitaEm, recusadaEm: envio.recusadaEm, expiraEm: envio.expiraEm })
			.where(eq(envioDeLead.id, envio.id.value))
	}

	async findById(id: string, tx?: Transaction): Promise<EnvioDoLead | null> {
		const [row] = await (tx ?? db).select().from(envioDeLead).where(eq(envioDeLead.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	override async findByIdTravado(id: string, tx: Transaction): Promise<EnvioDoLead | null> {
		const [row] = await tx.select().from(envioDeLead).where(eq(envioDeLead.id, id)).limit(1).for('update')
		return row ? toEntity(row) : null
	}

	async passarAoLead(deLeadId: string, paraLeadId: string, tx?: Transaction): Promise<number> {
		const linhas = await (tx ?? db)
			.update(envioDeLead)
			.set({ leadId: paraLeadId })
			.where(eq(envioDeLead.leadId, deLeadId))
			.returning({ id: envioDeLead.id })
		return linhas.length
	}

	/**
	 * O último é o que nasceu por último (`ordem`, identidade do banco): no mesmo milissegundo o uuid de
	 * desempate era aleatório, e o recusado mais velho podia passar por último (review do Codex na #189).
	 */
	async ultimoDoLead(leadId: string, tx?: Transaction): Promise<EnvioDoLead | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(envioDeLead)
			.where(eq(envioDeLead.leadId, leadId))
			.orderBy(desc(envioDeLead.ordem))
			.limit(1)
		return row ? toEntity(row) : null
	}
}
