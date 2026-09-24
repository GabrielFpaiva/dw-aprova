import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { db } from '@shared/db/drizzle'
import { cliente, consultaSerasa, jornada } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, exists, gt, lt, lte, ne, sql } from 'drizzle-orm'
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
		// A coluna é boolean; `restore` recusa o `false` que o tipo da entidade não admite.
		consentimento: row.consentimento as true | null,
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
		const consulta = (tx ?? db)
			.select()
			.from(consultaSerasa)
			.where(and(eq(consultaSerasa.cpf, cpf), eq(consultaSerasa.resultado, ResultadoConsulta.FALHOU)))
			.orderBy(asc(consultaSerasa.consultadaEm))
			.limit(1)
			.$dynamic()
		const [row] = await (tx ? consulta.for('update') : consulta)
		return row ? toEntity(row) : null
	}

	async travarCpf(cpf: string, tx: Transaction): Promise<void> {
		// `xact`: solta sozinho no commit ou no rollback, sem unlock esquecido segurando o CPF.
		await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`consulta_serasa:${cpf}`}, 0))`)
	}

	async pendentesVencidas(
		agora: Date,
		{ teto, intervaloMs, limite }: { teto: number; intervaloMs: number; limite: number },
		tx?: Transaction,
	): Promise<ConsultaSerasa[]> {
		const conn = tx ?? db
		/**
		 * Só a `FALHOU` de quem ainda espera por ela: um cliente com jornada em `CPF_INFORMADO`. A
		 * órfã (o cadastro do Hub que caiu depois da consulta) e a de jornada que já andou não têm
		 * a quem aplicar o resultado — a rotina as pularia sem contar tentativa, e, sendo as mais
		 * antigas, voltariam no topo de toda rodada até ocupar o limite inteiro.
		 */
		const esperaResultado = exists(
			conn
				.select({ um: sql`1` })
				.from(cliente)
				.innerJoin(jornada, eq(jornada.clienteId, cliente.id))
				.where(and(eq(cliente.cpf, consultaSerasa.cpf), eq(jornada.estado, 'CPF_INFORMADO'))),
		)
		const rows = await conn
			.select()
			.from(consultaSerasa)
			.where(
				and(
					eq(consultaSerasa.resultado, ResultadoConsulta.FALHOU),
					lt(consultaSerasa.tentativas, teto),
					lte(consultaSerasa.consultadaEm, new Date(agora.getTime() - intervaloMs)),
					esperaResultado,
				),
			)
			.orderBy(asc(consultaSerasa.consultadaEm))
			.limit(limite)
		return rows.map(toEntity)
	}

	async save(entity: ConsultaSerasa, tx?: Transaction): Promise<void> {
		// Autor e consentimento entram no `set`: uma tentativa nova sobre `FALHOU` pode trazê-los.
		const valores = {
			autorId: entity.autorId,
			consentimento: entity.consentimento,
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
				...valores,
			})
			.onConflictDoUpdate({ target: consultaSerasa.id, set: valores })
	}
}
