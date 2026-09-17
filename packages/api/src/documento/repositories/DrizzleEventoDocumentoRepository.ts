import { randomUUID } from 'node:crypto'
import type { AcaoDocumento, FinalidadeDownload } from '@documento/enums'
import { db } from '@shared/db/drizzle'
import { eventoDocumento as eventoDocumentoTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { desc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import {
	EventoDocumentoRepository,
	type EventoRegistrado,
	type RegistroDeEvento,
} from './EventoDocumentoRepository'

@injectable()
export class DrizzleEventoDocumentoRepository extends EventoDocumentoRepository {
	async registrar(evento: RegistroDeEvento, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(eventoDocumentoTable).values({
			id: randomUUID(),
			documentoId: evento.documentoId,
			usuarioId: evento.usuarioId,
			acao: evento.acao,
			finalidade: evento.finalidade,
			descricao: evento.descricao,
		})
	}

	async listarPorDocumento(documentoId: string, tx?: Transaction): Promise<EventoRegistrado[]> {
		const rows = await (tx ?? db)
			.select()
			.from(eventoDocumentoTable)
			.where(eq(eventoDocumentoTable.documentoId, documentoId))
			.orderBy(desc(eventoDocumentoTable.em))

		return rows.map(row => ({
			id: row.id,
			documentoId: row.documentoId,
			usuarioId: row.usuarioId,
			acao: row.acao as AcaoDocumento,
			finalidade: row.finalidade as FinalidadeDownload | null,
			descricao: row.descricao,
			em: row.em,
		}))
	}
}
