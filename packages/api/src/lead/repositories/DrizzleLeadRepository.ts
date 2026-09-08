import type { EscopoDeClientes } from '@cliente/objects'
import { Lead } from '@lead/entities'
import type { EstadoLead } from '@lead/enums'
import { db } from '@shared/db/drizzle'
import { cliente as clienteTable, lead as leadTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { LeadRepository } from './LeadRepository'

type Row = typeof leadTable.$inferSelect

const toEntity = (row: Row): Lead =>
	Lead.restore({
		id: row.id,
		clienteId: row.clienteId,
		estado: row.estado as EstadoLead,
		motivoLiberacao: row.motivoLiberacao,
		liberadoPor: row.liberadoPor,
		liberadoEm: row.liberadoEm,
	})

@injectable()
export class DrizzleLeadRepository extends LeadRepository {
	async findById(id: string, escopo: EscopoDeClientes, tx?: Transaction): Promise<Lead | null> {
		if (escopo.tipo === 'NENHUM') return null
		if (escopo.tipo === 'TODOS') return this.findByIdNoEscopo(id, tx)

		/** Mesmo join do `findMany`: a carteira mora no cliente, não no lead. */
		const conn = tx ?? db
		const [row] = await conn
			.select({ lead: leadTable })
			.from(leadTable)
			.innerJoin(clienteTable, eq(clienteTable.id, leadTable.clienteId))
			.where(and(eq(leadTable.id, id), eq(clienteTable.corretorId, escopo.corretorId)))
			.limit(1)

		return row ? toEntity(row.lead) : null
	}

	async findByIdNoEscopo(id: string, tx?: Transaction): Promise<Lead | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(leadTable).where(eq(leadTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByClienteId(clienteId: string, tx?: Transaction): Promise<Lead | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(leadTable).where(eq(leadTable.clienteId, clienteId)).limit(1)
		return row ? toEntity(row) : null
	}

	async findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Lead[]> {
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db

		if (escopo.tipo === 'TODOS') {
			const rows = await conn.select().from(leadTable)
			return rows.map(toEntity)
		}

		/** O escopo do lead é o do cliente dele: o filtro vem do join, não de coluna própria. */
		const rows = await conn
			.select({ lead: leadTable })
			.from(leadTable)
			.innerJoin(clienteTable, eq(clienteTable.id, leadTable.clienteId))
			.where(eq(clienteTable.corretorId, escopo.corretorId))

		return rows.map(row => toEntity(row.lead))
	}

	async save(entity: Lead, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			estado: entity.estado,
			motivoLiberacao: entity.motivoLiberacao,
			liberadoPor: entity.liberadoPor?.value ?? null,
			liberadoEm: entity.liberadoEm,
			updatedAt: new Date(),
		}

		await conn
			.insert(leadTable)
			.values({ id: entity.id.value, clienteId: entity.clienteId.value, ...valores })
			.onConflictDoUpdate({ target: leadTable.id, set: valores })
	}
}
