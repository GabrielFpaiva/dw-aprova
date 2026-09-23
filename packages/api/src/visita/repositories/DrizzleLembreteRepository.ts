import { db } from '@shared/db/drizzle'
import { visitaLembrete } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { EstadoLembrete, type TipoLembrete } from '@visita/enums'
import type { Lembrete, LembreteDevido } from '@visita/objects'
import { and, asc, eq, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { LembreteRepository } from './LembreteRepository'

@injectable()
export class DrizzleLembreteRepository extends LembreteRepository {
	async agendar(visitaId: string, lembretes: LembreteDevido[], tx?: Transaction): Promise<void> {
		if (lembretes.length === 0) return

		await (tx ?? db)
			.insert(visitaLembrete)
			.values(lembretes.map(l => ({ visitaId, tipo: l.tipo, enviarEm: l.enviarEm })))
	}

	async cancelarPendentes(visitaId: string, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(visitaLembrete)
			.set({ estado: EstadoLembrete.CANCELADO })
			.where(and(eq(visitaLembrete.visitaId, visitaId), eq(visitaLembrete.estado, EstadoLembrete.PENDENTE)))
	}

	async pendentesDaVisita(visitaId: string, tx?: Transaction): Promise<Lembrete[]> {
		const rows = await (tx ?? db)
			.select()
			.from(visitaLembrete)
			.where(and(eq(visitaLembrete.visitaId, visitaId), eq(visitaLembrete.estado, EstadoLembrete.PENDENTE)))
			.orderBy(asc(visitaLembrete.enviarEm), asc(visitaLembrete.id))

		return rows.map(row => ({
			id: row.id,
			visitaId: row.visitaId,
			tipo: row.tipo as TipoLembrete,
			enviarEm: row.enviarEm,
			estado: row.estado as EstadoLembrete,
		}))
	}

	async reivindicar(lembreteId: string, agora: Date, limite: Date, tx?: Transaction): Promise<boolean> {
		const { rows } = await (tx ?? db).execute<{ id: string }>(sql`
			update visita_lembrete l
			set estado = 'ENVIANDO', reivindicado_em = ${agora.toISOString()}
			from visita v
			where v.id = l.visita_id
				and l.id = ${lembreteId}
				and (
					l.estado = 'PENDENTE'
					or (l.estado = 'ENVIANDO' and l.reivindicado_em < ${limite.toISOString()})
				)
				and (
					v.estado = 'AGENDADA'
					or (v.estado = 'CANCELADA' and l.tipo = 'AVISO_CANCELAMENTO')
				)
			returning l.id
		`)

		return rows.length > 0
	}

	async concluir(lembreteId: string, quando: Date, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(visitaLembrete)
			.set({ estado: EstadoLembrete.ENVIADO, enviadoEm: quando })
			.where(and(eq(visitaLembrete.id, lembreteId), eq(visitaLembrete.estado, EstadoLembrete.ENVIANDO)))
	}

	async devolverParaFila(lembreteId: string, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(visitaLembrete)
			.set({ estado: EstadoLembrete.PENDENTE, reivindicadoEm: null })
			.where(and(eq(visitaLembrete.id, lembreteId), eq(visitaLembrete.estado, EstadoLembrete.ENVIANDO)))
	}
}
