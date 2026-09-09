import { Cliente } from '@cliente/entities'
import type { ApplicationErrors } from '@cliente/errors'
import type { EscopoDeClientes } from '@cliente/objects'
import { db } from '@shared/db/drizzle'
import { cliente as clienteTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { asc, desc, eq } from 'drizzle-orm'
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

	/**
	 * O `id` entra no `ORDER BY` como desempate porque `created_at` empata: dois clientes
	 * criados no mesmo instante ficariam em ordem arbitrária, e ordem arbitrária entre
	 * páginas é o que faz a página 2 repetir ou pular quem estava na 1.
	 */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Cliente[]> {
		/** Sem consulta: o banco não tem o que responder para quem não alcança ninguém. */
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db
		const query = conn
			.select()
			.from(clienteTable)
			.orderBy(desc(clienteTable.createdAt), asc(clienteTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)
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
			/**
			 * Inalcançável em READ COMMITTED: a releitura espera a outra transação terminar e
			 * enxerga a linha dela. Em REPEATABLE READ o snapshot é anterior, e aí este
			 * caminho existe — como `BaseError`, para o Router traduzir em vez de virar
			 * `Error` cru com o CPF de alguém na mensagem.
			 */
			throw new BaseError<ApplicationErrors>('CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO')
		}
		return existente
	}
}
