import { db } from '@shared/db/drizzle'
import { cliente, ETAPAS_ENCERRADAS, interesse, negociacao, visita } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, count, eq, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { CarteiraDoCorretor, type CarteiraMovida } from './CarteiraDoCorretor'

/** Os estados em que o interesse já acabou — o mesmo `where` do índice único parcial da tabela. */
const INTERESSE_ENCERRADO = ['CONVERTIDO', 'NAO_SELECIONADO'] as const
const ENCERRADAS = [...ETAPAS_ENCERRADAS]

@injectable()
export class DrizzleCarteiraDoCorretor extends CarteiraDoCorretor {
	async tamanho(corretorId: string, tx?: Transaction): Promise<number> {
		const conn = tx ?? db
		const contar = async (consulta: Promise<{ total: number }[]>) => (await consulta)[0]?.total ?? 0
		const partes = await Promise.all([
			contar(conn.select({ total: count() }).from(cliente).where(eq(cliente.corretorId, corretorId))),
			contar(
				conn
					.select({ total: count() })
					.from(negociacao)
					.where(and(eq(negociacao.corretorId, corretorId), notInArray(negociacao.etapa, ENCERRADAS))),
			),
			contar(
				conn
					.select({ total: count() })
					.from(interesse)
					.where(
						and(eq(interesse.corretorId, corretorId), notInArray(interesse.estado, [...INTERESSE_ENCERRADO])),
					),
			),
			contar(
				conn
					.select({ total: count() })
					.from(visita)
					.where(and(eq(visita.corretorId, corretorId), eq(visita.estado, 'AGENDADA'))),
			),
		])
		return partes.reduce((soma, parte) => soma + parte, 0)
	}

	async transferir(origemId: string, destinoId: string, tx: Transaction): Promise<CarteiraMovida> {
		const clientes = await tx
			.update(cliente)
			.set({ corretorId: destinoId })
			.where(eq(cliente.corretorId, origemId))
			.returning({ id: cliente.id })
		/** Só o corretor: o correspondente e o processo na Caixa continuam onde estão (spec). */
		const negociacoes = await tx
			.update(negociacao)
			.set({ corretorId: destinoId })
			.where(and(eq(negociacao.corretorId, origemId), notInArray(negociacao.etapa, ENCERRADAS)))
			.returning({ id: negociacao.id })
		const interesses = await tx
			.update(interesse)
			.set({ corretorId: destinoId })
			.where(and(eq(interesse.corretorId, origemId), notInArray(interesse.estado, [...INTERESSE_ENCERRADO])))
			.returning({ id: interesse.id })
		const visitas = await tx
			.update(visita)
			.set({ corretorId: destinoId })
			.where(and(eq(visita.corretorId, origemId), eq(visita.estado, 'AGENDADA')))
			.returning({ id: visita.id })
		return {
			clientes: clientes.length,
			negociacoes: negociacoes.length,
			interesses: interesses.length,
			visitas: visitas.length,
		}
	}
}
