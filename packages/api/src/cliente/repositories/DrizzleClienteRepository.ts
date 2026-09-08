import { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import { db } from '@shared/db/drizzle'
import { cliente as clienteTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ClienteRepository } from './ClienteRepository'

type Row = typeof clienteTable.$inferSelect

const toEntity = (row: Row): Cliente =>
	Cliente.restore({
		id: row.id,
		cpf: row.cpf,
		nome: row.nome,
		email: row.email,
		telefone: row.telefone,
		corretorId: row.corretorId,
	})

@injectable()
export class DrizzleClienteRepository extends ClienteRepository {
	async findById(id: string, tx?: Transaction): Promise<Cliente | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(clienteTable).where(eq(clienteTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByCpf(cpf: string, tx?: Transaction): Promise<Cliente | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(clienteTable)
			.where(eq(clienteTable.cpf, cpf.replace(/\D/g, '')))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente[]> {
		/** Sem consulta: o banco não tem o que responder para quem não alcança ninguém. */
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db
		const query = conn.select().from(clienteTable)
		const rows =
			escopo.tipo === 'CARTEIRA'
				? await query.where(eq(clienteTable.corretorId, escopo.corretorId))
				: await query

		return rows.map(toEntity)
	}

	async save(entity: Cliente, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			nome: entity.nome,
			email: entity.email,
			telefone: entity.telefone,
			corretorId: entity.corretorId?.value ?? null,
			updatedAt: new Date(),
		}

		await conn
			.insert(clienteTable)
			.values({ id: entity.id.value, cpf: entity.cpf.value, ...valores })
			.onConflictDoUpdate({ target: clienteTable.id, set: valores })
	}
}
