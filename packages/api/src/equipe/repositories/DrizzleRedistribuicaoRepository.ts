import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { redistribuicao as redistribuicaoTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { asc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { RedistribuicaoRepository, type RegistroDeRedistribuicao } from './RedistribuicaoRepository'

@injectable()
export class DrizzleRedistribuicaoRepository extends RedistribuicaoRepository {
	/** Um `INSERT` para o lote inteiro: são linhas de um mesmo ato, e vão na mesma ida ao banco. */
	async registrar(movimentos: RegistroDeRedistribuicao[], tx?: Transaction): Promise<void> {
		if (movimentos.length === 0) return

		await (tx ?? db).insert(redistribuicaoTable).values(
			movimentos.map(movimento => ({
				id: randomUUID(),
				processoId: movimento.processoId,
				origemId: movimento.origemId,
				destinoId: movimento.destinoId,
				movidoPor: movimento.movidoPor,
			})),
		)
	}

	async listarPorProcesso(processoId: string, tx?: Transaction): Promise<RegistroDeRedistribuicao[]> {
		const rows = await (tx ?? db)
			.select()
			.from(redistribuicaoTable)
			.where(eq(redistribuicaoTable.processoId, processoId))
			.orderBy(asc(redistribuicaoTable.movidoEm))

		return rows.map(row => ({
			processoId: row.processoId,
			origemId: row.origemId,
			destinoId: row.destinoId,
			movidoPor: row.movidoPor,
		}))
	}
}
