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

	/**
	 * Regrava a linha daquele id. O conflito é no id de propósito: aqui é a mesma pessoa
	 * sendo atualizada. Criar cliente novo é `insertOrFind`, que trata o CPF — conflitar no
	 * CPF por aqui sobrescreveria nome, e-mail e telefone de quem já existe com os nulos de
	 * uma entidade recém-criada.
	 */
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

	/**
	 * `ON CONFLICT (cpf) DO NOTHING` em vez de deixar estourar a violação de unicidade: o
	 * insert que perde a corrida não devolve linha, e a releitura — que espera a outra
	 * transação terminar — acha o cliente que ficou. Sem erro, sem transação abortada.
	 */
	async insertOrFind(entity: Cliente, tx?: Transaction): Promise<Cliente> {
		const conn = tx ?? db
		const [row] = await conn
			.insert(clienteTable)
			.values({
				id: entity.id.value,
				cpf: entity.cpf.value,
				nome: entity.nome,
				email: entity.email,
				telefone: entity.telefone,
				corretorId: entity.corretorId?.value ?? null,
			})
			.onConflictDoNothing({ target: clienteTable.cpf })
			.returning()

		if (row) return toEntity(row)

		const existente = await this.findByCpf(entity.cpf.value, tx)
		if (!existente) {
			throw new Error(`cliente com CPF ${entity.cpf.value} não foi inserido nem encontrado`)
		}
		return existente
	}
}
