import { DocumentoPersonalizado } from '@documento/entities'
import { db } from '@shared/db/drizzle'
import { documentoPersonalizado as vagaTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { asc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { DocumentoPersonalizadoRepository } from './DocumentoPersonalizadoRepository'

const toEntity = (row: typeof vagaTable.$inferSelect): DocumentoPersonalizado =>
	DocumentoPersonalizado.restore({
		id: row.id,
		clienteId: row.clienteId,
		negociacaoId: row.negociacaoId,
		nome: row.nome,
		descricao: row.descricao,
		criadoPor: row.criadoPor,
		criadoEm: row.createdAt,
	})

@injectable()
export class DrizzleDocumentoPersonalizadoRepository extends DocumentoPersonalizadoRepository {
	async insert(vaga: DocumentoPersonalizado, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(vagaTable).values({
			id: vaga.id.value,
			clienteId: vaga.clienteId.value,
			negociacaoId: vaga.negociacaoId.value,
			nome: vaga.nome,
			descricao: vaga.descricao,
			criadoPor: vaga.criadoPor.value,
			createdAt: vaga.criadoEm,
		})
	}

	async findById(id: string, tx?: Transaction): Promise<DocumentoPersonalizado | null> {
		const [row] = await (tx ?? db).select().from(vagaTable).where(eq(vagaTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async delete(id: string, tx?: Transaction): Promise<void> {
		await (tx ?? db).delete(vagaTable).where(eq(vagaTable.id, id))
	}

	async findDoCliente(clienteId: string, tx?: Transaction): Promise<DocumentoPersonalizado[]> {
		const rows = await (tx ?? db)
			.select()
			.from(vagaTable)
			.where(eq(vagaTable.clienteId, clienteId))
			.orderBy(asc(vagaTable.createdAt), asc(vagaTable.id))
		return rows.map(toEntity)
	}
}
