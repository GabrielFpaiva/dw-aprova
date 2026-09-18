import { db } from '@shared/db/drizzle'
import { solicitacao as solicitacaoTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, type TipoSolicitacao } from '@solicitacao/enums'
import { and, asc, desc, eq, type SQL } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type FiltroSolicitacao, SolicitacaoRepository } from './SolicitacaoRepository'

type Row = typeof solicitacaoTable.$inferSelect

const toEntity = (row: Row): Solicitacao =>
	Solicitacao.restore({
		id: row.id,
		negociacaoId: row.negociacaoId,
		tipo: row.tipo as TipoSolicitacao,
		solicitanteId: row.solicitanteId,
		motivo: row.motivo,
		estado: row.estado as EstadoSolicitacao,
		unidadeNovaId: row.unidadeNovaId,
		decisorId: row.decisorId,
		motivoDecisao: row.motivoDecisao,
		decididaEm: row.decididaEm,
		criadaEm: row.createdAt,
	})

@injectable()
export class DrizzleSolicitacaoRepository extends SolicitacaoRepository {
	async findById(id: string, tx?: Transaction): Promise<Solicitacao | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(solicitacaoTable).where(eq(solicitacaoTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	override async findByIdForUpdate(id: string, tx: Transaction): Promise<Solicitacao | null> {
		const [row] = await tx
			.select()
			.from(solicitacaoTable)
			.where(eq(solicitacaoTable.id, id))
			.limit(1)
			.for('update')
		return row ? toEntity(row) : null
	}

	async findPendenteDaNegociacao(negociacaoId: string, tx?: Transaction): Promise<Solicitacao | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(solicitacaoTable)
			.where(
				and(
					eq(solicitacaoTable.negociacaoId, negociacaoId),
					eq(solicitacaoTable.estado, EstadoSolicitacao.PENDENTE),
				),
			)
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findMany(filtro: FiltroSolicitacao, pagina: Pagina, tx?: Transaction): Promise<Solicitacao[]> {
		const conn = tx ?? db
		const condicoes: SQL[] = []
		if (filtro.solicitanteId) condicoes.push(eq(solicitacaoTable.solicitanteId, filtro.solicitanteId))
		if (filtro.estado) condicoes.push(eq(solicitacaoTable.estado, filtro.estado))

		const query = conn
			.select()
			.from(solicitacaoTable)
			.orderBy(desc(solicitacaoTable.createdAt), asc(solicitacaoTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		const rows = condicoes.length > 0 ? await query.where(and(...condicoes)) : await query
		return rows.map(toEntity)
	}

	/**
	 * Conflita no `id`: a solicitação é criada uma vez e depois só é decidida. As duas
	 * unicidades que importam — uma pendente por negociação, uma por unidade nova — são dos
	 * índices parciais, e a violação sobe para o usecase traduzir.
	 */
	async save(entity: Solicitacao, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			estado: entity.estado,
			decisorId: entity.decisorId?.value ?? null,
			motivoDecisao: entity.motivoDecisao,
			decididaEm: entity.decididaEm,
			updatedAt: new Date(),
		}

		await conn
			.insert(solicitacaoTable)
			.values({
				id: entity.id.value,
				negociacaoId: entity.negociacaoId.value,
				tipo: entity.tipo,
				solicitanteId: entity.solicitanteId.value,
				motivo: entity.motivo,
				unidadeNovaId: entity.unidadeNovaId?.value ?? null,
				...valores,
			})
			.onConflictDoUpdate({ target: solicitacaoTable.id, set: valores })
	}
}
