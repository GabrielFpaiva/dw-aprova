import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { acessoDocumento as acessoDocumentoTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, gt } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { AcessoDocumentoRepository, type NovaConcessao } from './AcessoDocumentoRepository'

@injectable()
export class DrizzleAcessoDocumentoRepository extends AcessoDocumentoRepository {
	async conceder(concessao: NovaConcessao, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(acessoDocumentoTable).values({
			id: randomUUID(),
			negociacaoId: concessao.negociacaoId,
			concedidoA: concessao.concedidoA,
			concedidoPor: concessao.concedidoPor,
			motivo: concessao.motivo,
			expiraEm: concessao.expiraEm,
		})
	}

	async temConcessaoViva(
		negociacaoId: string,
		usuarioId: string,
		agora: Date,
		tx?: Transaction,
	): Promise<boolean> {
		const [linha] = await (tx ?? db)
			.select({ id: acessoDocumentoTable.id })
			.from(acessoDocumentoTable)
			.where(
				and(
					eq(acessoDocumentoTable.negociacaoId, negociacaoId),
					eq(acessoDocumentoTable.concedidoA, usuarioId),
					gt(acessoDocumentoTable.expiraEm, agora),
				),
			)
			.limit(1)

		return linha !== undefined
	}
}
