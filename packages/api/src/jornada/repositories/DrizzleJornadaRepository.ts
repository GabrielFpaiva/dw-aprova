import { Jornada } from '@jornada/entities'
import type { EstadoJornada, TipoRenda } from '@jornada/enums'
import { db } from '@shared/db/drizzle'
import { jornada as jornadaTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { JornadaRepository } from './JornadaRepository'

type Row = typeof jornadaTable.$inferSelect

const toEntity = (row: Row): Jornada =>
	Jornada.restore({
		id: row.id,
		clienteId: row.clienteId,
		estado: row.estado as EstadoJornada,
		tipoRenda: row.tipoRenda as TipoRenda | null,
		documentosEnviados: row.documentosEnviados,
	})

@injectable()
export class DrizzleJornadaRepository extends JornadaRepository {
	async findById(id: string, tx?: Transaction): Promise<Jornada | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(jornadaTable).where(eq(jornadaTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByClienteId(clienteId: string, tx?: Transaction): Promise<Jornada | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(jornadaTable).where(eq(jornadaTable.clienteId, clienteId)).limit(1)
		return row ? toEntity(row) : null
	}

	override async findByClienteIdForUpdate(clienteId: string, tx: Transaction): Promise<Jornada | null> {
		const [row] = await tx
			.select()
			.from(jornadaTable)
			.where(eq(jornadaTable.clienteId, clienteId))
			.limit(1)
			.for('update')
		return row ? toEntity(row) : null
	}

	async save(entity: Jornada, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		await conn
			.insert(jornadaTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				estado: entity.estado,
				tipoRenda: entity.tipoRenda,
				documentosEnviados: entity.documentosEnviados,
				updatedAt: new Date(),
			})
			.onConflictDoUpdate({
				target: jornadaTable.id,
				set: {
					estado: entity.estado,
					tipoRenda: entity.tipoRenda,
					documentosEnviados: entity.documentosEnviados,
					updatedAt: new Date(),
				},
			})
	}
}
