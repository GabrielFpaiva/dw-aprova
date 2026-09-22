import { db } from '@shared/db/drizzle'
import { preferenciaNotificacao } from '@shared/db/drizzle/schema'
import type { Preferencia } from '@shared/notificacao'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { PreferenciaRepository } from './PreferenciaRepository'

@injectable()
export class DrizzlePreferenciaRepository extends PreferenciaRepository {
	async buscar(usuarioId: string, tx?: Transaction): Promise<Preferencia | null> {
		const [linha] = await (tx ?? db)
			.select({
				tiposSemEmail: preferenciaNotificacao.tiposSemEmail,
				frequencia: preferenciaNotificacao.frequencia,
			})
			.from(preferenciaNotificacao)
			.where(eq(preferenciaNotificacao.usuarioId, usuarioId))
		return linha ?? null
	}

	async salvar(usuarioId: string, preferencia: Preferencia, tx?: Transaction): Promise<void> {
		const valores = {
			tiposSemEmail: [...preferencia.tiposSemEmail],
			frequencia: preferencia.frequencia,
			atualizadaEm: new Date(),
		}
		await (tx ?? db)
			.insert(preferenciaNotificacao)
			.values({ usuarioId, ...valores })
			.onConflictDoUpdate({ target: preferenciaNotificacao.usuarioId, set: valores })
	}
}
