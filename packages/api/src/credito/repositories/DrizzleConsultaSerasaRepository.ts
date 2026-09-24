import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { db } from '@shared/db/drizzle'
import { consultaSerasa } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, gt, lt, lte, ne } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ConsultaSerasaRepository } from './ConsultaSerasaRepository'

type Row = typeof consultaSerasa.$inferSelect

const toEntity = (row: Row): ConsultaSerasa =>
	ConsultaSerasa.restore({
		id: row.id,
		cpf: row.cpf,
		resultado: row.resultado as ResultadoConsulta,
		consultadaEm: row.consultadaEm,
		validaAte: row.validaAte,
		autorId: row.autorId,
		consentimento: row.consentimento,
		tentativas: row.tentativas,
		erro: row.erro,
	})

@injectable()
export class DrizzleConsultaSerasaRepository extends ConsultaSerasaRepository {
	async findValida(cpf: string, agora: Date, tx?: Transaction): Promise<ConsultaSerasa | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(consultaSerasa)
			.where(
				and(
					eq(consultaSerasa.cpf, cpf),
					ne(consultaSerasa.resultado, ResultadoConsulta.FALHOU),
					gt(consultaSerasa.validaAte, agora),
				),
			)
			.orderBy(desc(consultaSerasa.validaAte))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findPendente(cpf: string, tx?: Transaction): Promise<ConsultaSerasa | null> {
		const condicao = and(eq(consultaSerasa.cpf, cpf), eq(consultaSerasa.resultado, ResultadoConsulta.FALHOU))
		if (tx) {
			const [row] = await tx
				.select()
				.from(consultaSerasa)
				.where(condicao)
				.orderBy(asc(consultaSerasa.consultadaEm))
				.limit(1)
				.for('update')
			return row ? toEntity(row) : null
		}
		const [row] = await db
			.select()
			.from(consultaSerasa)
			.where(condicao)
			.orderBy(asc(consultaSerasa.consultadaEm))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async pendentesVencidas(
		agora: Date,
		{ teto, intervaloMs, limite }: { teto: number; intervaloMs: number; limite: number },
		tx?: Transaction,
	): Promise<ConsultaSerasa[]> {
		const rows = await (tx ?? db)
			.select()
			.from(consultaSerasa)
			.where(
				and(
					eq(consultaSerasa.resultado, ResultadoConsulta.FALHOU),
					lt(consultaSerasa.tentativas, teto),
					lte(consultaSerasa.consultadaEm, new Date(agora.getTime() - intervaloMs)),
				),
			)
			.orderBy(asc(consultaSerasa.consultadaEm))
			.limit(limite)
		return rows.map(toEntity)
	}

	async save(entity: ConsultaSerasa, tx?: Transaction): Promise<void> {
		const valores = {
			resultado: entity.resultado,
			consultadaEm: entity.consultadaEm,
			validaAte: entity.validaAte,
			tentativas: entity.tentativas,
			erro: entity.erro,
		}
		await (tx ?? db)
			.insert(consultaSerasa)
			.values({
				id: entity.id.value,
				cpf: entity.cpf.value,
				autorId: entity.autorId,
				consentimento: entity.consentimento,
				...valores,
			})
			.onConflictDoUpdate({ target: consultaSerasa.id, set: valores })
	}
}
