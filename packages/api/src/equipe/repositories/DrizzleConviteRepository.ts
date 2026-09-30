import { Convite } from '@equipe/entities'
import { dadosDoCorretorDaLinha, linhaDosDadosDoCorretor } from '@equipe/objects'
import { type Papel, papelVigente } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { convite as conviteTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, isNull } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ConviteRepository } from './ConviteRepository'

type Row = typeof conviteTable.$inferSelect

const toEntity = (row: Row): Convite =>
	Convite.restore({
		id: row.id,
		nome: row.nome,
		email: row.email,
		// Task 59: o convite ainda `DONO` (antes da 0048) convida um Gerente.
		papel: papelVigente(row.papel) ?? (row.papel as Papel),
		tokenHash: row.tokenHash,
		expiraEm: row.expiraEm,
		aceitoEm: row.aceitoEm,
		criadoPor: row.criadoPor,
		dadosDoCorretor: dadosDoCorretorDaLinha(row),
	})

@injectable()
export class DrizzleConviteRepository extends ConviteRepository {
	async findByTokenHash(tokenHash: string, tx?: Transaction): Promise<Convite | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(conviteTable)
			.where(eq(conviteTable.tokenHash, tokenHash))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findByTokenHashParaAtualizar(tokenHash: string, tx: Transaction): Promise<Convite | null> {
		const [row] = await tx
			.select()
			.from(conviteTable)
			.where(eq(conviteTable.tokenHash, tokenHash))
			.limit(1)
			.for('update')
		return row ? toEntity(row) : null
	}

	async findByIdParaAtualizar(id: string, tx: Transaction): Promise<Convite | null> {
		const [row] = await tx.select().from(conviteTable).where(eq(conviteTable.id, id)).limit(1).for('update')
		return row ? toEntity(row) : null
	}

	async findPendentePorEmail(email: string, tx?: Transaction): Promise<Convite | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(conviteTable)
			.where(and(eq(conviteTable.email, email), isNull(conviteTable.aceitoEm)))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async insert(entity: Convite, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(conviteTable).values({
			id: entity.id.value,
			nome: entity.nome,
			email: entity.email,
			papel: entity.papel,
			tokenHash: entity.tokenHash,
			expiraEm: entity.expiraEm,
			aceitoEm: entity.aceitoEm,
			criadoPor: entity.criadoPor.value,
			...linhaDosDadosDoCorretor(entity.dadosDoCorretor),
		})
	}

	/**
	 * Depois de emitido, mudam só o aceite e — no reenvio — o hash e o prazo. Nome, papel e os
	 * dados do corretor são a decisão de quem convidou, e regravá-los aqui permitiria adulterar o convite
	 * depois de enviado — trocar o papel de um link que já está na caixa de entrada de alguém.
	 */
	async save(entity: Convite, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(conviteTable)
			.set({
				aceitoEm: entity.aceitoEm,
				tokenHash: entity.tokenHash,
				expiraEm: entity.expiraEm,
				updatedAt: new Date(),
			})
			.where(eq(conviteTable.id, entity.id.value))
	}
}
