import { FollowUp } from '@followup/entities'
import type { EncerramentoDoFollowUp, EstadoDoFollowUp, MotivoDoFollowUp } from '@followup/enums'
import { db } from '@shared/db/drizzle'
import { cliente, followUp as tabela } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { FollowUpRepository } from './FollowUpRepository'
import { DONO_DO_FOLLOW_UP, RETOMADO } from './regras'

const entidade = (linha: typeof tabela.$inferSelect): FollowUp =>
	FollowUp.restore({
		...linha,
		motivo: linha.motivo as MotivoDoFollowUp,
		estado: linha.estado as EstadoDoFollowUp,
		encerramento: linha.encerramento as EncerramentoDoFollowUp | null,
	})

@injectable()
export class DrizzleFollowUpRepository extends FollowUpRepository {
	async findById(id: string, tx?: Transaction): Promise<FollowUp | null> {
		const [linha] = await (tx ?? db).select().from(tabela).where(eq(tabela.id, id)).limit(1)
		return linha ? entidade(linha) : null
	}

	async findByIdTravado(id: string, tx: Transaction): Promise<FollowUp | null> {
		const [linha] = await tx.select().from(tabela).where(eq(tabela.id, id)).limit(1).for('update')
		return linha ? entidade(linha) : null
	}

	async ativoDoClienteTravado(clienteId: string, tx: Transaction): Promise<FollowUp | null> {
		const [linha] = await tx
			.select()
			.from(tabela)
			.where(and(eq(tabela.clienteId, clienteId), eq(tabela.estado, 'ATIVO')))
			.limit(1)
			.for('update')
		return linha ? entidade(linha) : null
	}

	async travarClienteParaAgendar(clienteId: string, tx: Transaction): Promise<void> {
		await tx.select({ id: cliente.id }).from(cliente).where(eq(cliente.id, clienteId)).for('key share')
	}

	async salvar(followUp: FollowUp, tx?: Transaction): Promise<void> {
		const { id, clienteId, negociacaoId, processoId, motivo, criadoEm, ...mutaveis } = followUp.toProps()
		await (tx ?? db)
			.insert(tabela)
			.values({ id, clienteId, negociacaoId, processoId, motivo, criadoEm, ...mutaveis })
			.onConflictDoUpdate({ target: tabela.id, set: mutaveis })
	}

	async retomado(id: string, tx?: Transaction): Promise<boolean> {
		const { rows } = await (tx ?? db).execute<{ retomado: boolean }>(
			sql`select ${RETOMADO} as retomado from follow_up f where f.id = ${id}`,
		)
		return rows[0]?.retomado === true
	}

	async donoDe(id: string, tx?: Transaction): Promise<string | null> {
		const { rows } = await (tx ?? db).execute<{ dono: string | null }>(
			sql`select ${DONO_DO_FOLLOW_UP} as dono from follow_up f where f.id = ${id}`,
		)
		return rows[0]?.dono ?? null
	}
}
