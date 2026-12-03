import { Mensagem } from '@atendimento/entities'
import type { AutorMensagem } from '@atendimento/enums'
import { db } from '@shared/db/drizzle'
import { mensagem as mensagemTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { desc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { MensagemRepository } from './MensagemRepository'

@injectable()
export class DrizzleMensagemRepository extends MensagemRepository {
	async registrar(entity: Mensagem, tx?: Transaction): Promise<boolean> {
		const linhas = await (tx ?? db)
			.insert(mensagemTable)
			.values(entity.props())
			.onConflictDoNothing({ target: mensagemTable.idExterno })
			.returning({ id: mensagemTable.id })
		return linhas.length > 0
	}

	async recentes(conversaId: string, limite: number, tx?: Transaction): Promise<Mensagem[]> {
		const rows = await (tx ?? db)
			.select()
			.from(mensagemTable)
			.where(eq(mensagemTable.conversaId, conversaId))
			.orderBy(desc(mensagemTable.ordem))
			.limit(limite)
		return rows.reverse().map(row => Mensagem.restore({ ...row, autor: row.autor as AutorMensagem }))
	}
}
