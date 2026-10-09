import type { EscopoDeClientes } from '@cliente/objects'
import type { PreferenciaAndar } from '@estoque/enums'
import { Interesse } from '@interesse/entities'
import { ESTADOS_TERMINAIS, type EstadoInteresse } from '@interesse/enums'
import { db } from '@shared/db/drizzle'
import { interesse as interesseTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { InteresseRepository } from './InteresseRepository'

type Row = typeof interesseTable.$inferSelect

const toEntity = (row: Row): Interesse =>
	Interesse.restore({
		id: row.id,
		clienteId: row.clienteId,
		empreendimentoId: row.empreendimentoId,
		preferenciaAndar: row.preferenciaAndar as PreferenciaAndar | null,
		unidadeId: row.unidadeId,
		corretorId: row.corretorId,
		estado: row.estado as EstadoInteresse,
		observacao: row.observacao,
		encerradoEm: row.encerradoEm,
	})

/**
 * Vem de `ESTADOS_TERMINAIS`, o mesmo conjunto que `Interesse.estaVivo` consulta — um
 * estado terminal novo na entidade passa a valer aqui sem precisar lembrar de atualizar
 * uma segunda lista.
 */
const TERMINAIS = [...ESTADOS_TERMINAIS]

@injectable()
export class DrizzleInteresseRepository extends InteresseRepository {
	async findById(id: string, tx?: Transaction): Promise<Interesse | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(interesseTable).where(eq(interesseTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByIdTravado(id: string, tx: Transaction): Promise<Interesse | null> {
		const [row] = await tx
			.select()
			.from(interesseTable)
			.where(eq(interesseTable.id, id))
			.limit(1)
			.for('update')
		return row ? toEntity(row) : null
	}

	async findVivosDoCliente(clienteId: string, tx?: Transaction): Promise<Interesse[]> {
		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(interesseTable)
			.where(and(eq(interesseTable.clienteId, clienteId), notInArray(interesseTable.estado, TERMINAIS)))
		return rows.map(toEntity)
	}

	async findVivosDaUnidade(unidadeId: string, tx?: Transaction): Promise<Interesse[]> {
		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(interesseTable)
			.where(and(eq(interesseTable.unidadeId, unidadeId), notInArray(interesseTable.estado, TERMINAIS)))
		return rows.map(toEntity)
	}

	/**
	 * `id` desempata o `ORDER BY` porque `created_at` empata: dois interesses criados no
	 * mesmo instante ficariam em ordem arbitrária, e ordem arbitrária entre páginas faz a
	 * página 2 repetir ou pular quem estava na 1.
	 */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Interesse[]> {
		if (escopo.tipo === 'NENHUM') return []
		/** O correspondente entra depois que a venda começa: fila de interesse não é dele. */
		if (escopo.tipo === 'ATRIBUIDOS') return []

		const conn = tx ?? db
		const query = conn
			.select()
			.from(interesseTable)
			.orderBy(desc(interesseTable.createdAt), asc(interesseTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		const rows =
			escopo.tipo === 'CARTEIRA'
				? await query.where(eq(interesseTable.corretorId, escopo.corretorId))
				: await query

		return rows.map(toEntity)
	}

	/**
	 * Conflita no `id`: aqui é sempre o mesmo interesse sendo atualizado. A unicidade que
	 * importa — um interesse vivo por cliente e unidade — é do índice parcial, e a violação
	 * dele sobe para o usecase traduzir.
	 */
	async save(entity: Interesse, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			estado: entity.estado,
			// muda pelo `preferir` (o `AbrirNegociacaoDireta` com outro andar): sem ela no update, a troca se perdia
			preferenciaAndar: entity.preferenciaAndar,
			observacao: entity.observacao,
			encerradoEm: entity.encerradoEm,
			updatedAt: new Date(),
		}

		await conn
			.insert(interesseTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				/** Nulo só no de antes, com unidade: o gatilho da 0064 (task 93) o deriva dela. */
				empreendimentoId: entity.empreendimentoId?.value as string,
				unidadeId: entity.unidadeId?.value ?? null,
				corretorId: entity.corretorId?.value ?? null,
				...valores,
			})
			.onConflictDoUpdate({ target: interesseTable.id, set: valores })
	}
}
