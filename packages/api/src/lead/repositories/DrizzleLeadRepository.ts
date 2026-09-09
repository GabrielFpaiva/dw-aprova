import type { EscopoDeClientes } from '@cliente/objects'
import { Lead } from '@lead/entities'
import type { EstadoLead } from '@lead/enums'
import { db } from '@shared/db/drizzle'
import { cliente as clienteTable, lead as leadTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq } from 'drizzle-orm'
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

	/** Mesma ordem e mesmo desempate de `ClienteRepository.findMany`, pelo mesmo motivo. */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Lead[]> {
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db

		if (escopo.tipo === 'TODOS') {
			const rows = await conn
				.select()
				.from(leadTable)
				.orderBy(desc(leadTable.createdAt), asc(leadTable.id))
				.limit(pagina.limite)
				.offset(pagina.offset)
			return rows.map(toEntity)
		}

		/** O escopo do lead é o do cliente dele: o filtro vem do join, não de coluna própria. */
		const rows = await conn
			.select({ lead: leadTable })
			.from(leadTable)
			.innerJoin(clienteTable, eq(clienteTable.id, leadTable.clienteId))
			.where(eq(clienteTable.corretorId, escopo.corretorId))
			.orderBy(desc(leadTable.createdAt), asc(leadTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		return rows.map(row => toEntity(row.lead))
	}

	/**
	 * Regrava a linha daquele id. O conflito é no id de propósito: aqui é o mesmo lead
	 * mudando de estado. Abrir lead novo é `insertOrFind`, que trata o `cliente_id`.
	 */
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

	/**
	 * `ON CONFLICT (cliente_id) DO NOTHING` em vez de deixar estourar a violação de
	 * unicidade: quem perde a corrida não devolve linha, e a releitura — que espera a outra
	 * transação terminar — acha o lead que ficou. Sem erro, sem transação abortada.
	 */
	async insertOrFind(entity: Lead, tx?: Transaction): Promise<Lead> {
		const conn = tx ?? db
		const [row] = await conn
			.insert(leadTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				estado: entity.estado,
				motivoLiberacao: entity.motivoLiberacao,
				liberadoPor: entity.liberadoPor?.value ?? null,
				liberadoEm: entity.liberadoEm,
			})
			.onConflictDoNothing({ target: leadTable.clienteId })
			.returning()

		if (row) return toEntity(row)

		const existente = await this.findByClienteId(entity.clienteId.value, tx)
		if (!existente) {
			throw new Error(`lead do cliente ${entity.clienteId.value} não foi inserido nem encontrado`)
		}
		return existente
	}
}
