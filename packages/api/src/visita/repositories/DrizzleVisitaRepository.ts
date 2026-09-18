import type { EscopoDeClientes } from '@cliente/objects'
import { db } from '@shared/db/drizzle'
import { visita as visitaTable, visitaHistorico } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { Visita } from '@visita/entities'
import { ESTADOS_TERMINAIS, type EstadoVisita } from '@visita/enums'
import { and, asc, eq, gte, lte, notInArray, type SQL } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import type { FiltroDeVisitas, Remarcacao } from './VisitaRepository'
import { VisitaRepository } from './VisitaRepository'

type Row = typeof visitaTable.$inferSelect

const toEntity = (row: Row): Visita =>
	Visita.restore({
		id: row.id,
		interesseId: row.interesseId,
		clienteId: row.clienteId,
		unidadeId: row.unidadeId,
		corretorId: row.corretorId,
		estado: row.estado as EstadoVisita,
		inicioEm: row.inicioEm,
		fimEm: row.fimEm,
		local: row.local,
		observacao: row.observacao,
		encerradaEm: row.encerradaEm,
		motivoEncerramento: row.motivoEncerramento,
	})

/**
 * Vem de `ESTADOS_TERMINAIS`, o mesmo conjunto que `Visita.estaViva` consulta — desfecho
 * novo na entidade passa a valer aqui sem precisar lembrar de uma segunda lista.
 */
const TERMINAIS = [...ESTADOS_TERMINAIS]

@injectable()
export class DrizzleVisitaRepository extends VisitaRepository {
	async findById(id: string, tx?: Transaction): Promise<Visita | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(visitaTable).where(eq(visitaTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findVivaDoInteresse(interesseId: string, tx?: Transaction): Promise<Visita | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(visitaTable)
			.where(and(eq(visitaTable.interesseId, interesseId), notInArray(visitaTable.estado, TERMINAIS)))
			.limit(1)
		return row ? toEntity(row) : null
	}

	/**
	 * `id` desempata o `ORDER BY` porque `inicio_em` empata: duas visitas na mesma hora
	 * ficariam em ordem arbitrária, e ordem arbitrária entre páginas faz a página 2 repetir
	 * ou pular quem estava na 1.
	 */
	async findMany(
		escopo: EscopoDeClientes,
		filtro: FiltroDeVisitas,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<Visita[]> {
		if (escopo.tipo === 'NENHUM') return []
		/** A visita acontece antes de existir negociação: o correspondente não alcança. */
		if (escopo.tipo === 'ATRIBUIDOS') return []

		const condicoes: SQL[] = []
		if (escopo.tipo === 'CARTEIRA') condicoes.push(eq(visitaTable.corretorId, escopo.corretorId))
		if (filtro.clienteId) condicoes.push(eq(visitaTable.clienteId, filtro.clienteId))
		if (filtro.interesseId) condicoes.push(eq(visitaTable.interesseId, filtro.interesseId))
		if (filtro.de) condicoes.push(gte(visitaTable.inicioEm, filtro.de))
		if (filtro.ate) condicoes.push(lte(visitaTable.inicioEm, filtro.ate))

		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(visitaTable)
			.where(condicoes.length ? and(...condicoes) : undefined)
			.orderBy(asc(visitaTable.inicioEm), asc(visitaTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		return rows.map(toEntity)
	}

	/**
	 * Conflita no `id`: aqui é sempre a mesma visita sendo atualizada. A unicidade que
	 * importa — uma visita viva por interesse — é do índice parcial, e a violação dele sobe
	 * para o usecase traduzir.
	 */
	async save(entity: Visita, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			estado: entity.estado,
			inicioEm: entity.inicioEm,
			fimEm: entity.fimEm,
			local: entity.local,
			observacao: entity.observacao,
			encerradaEm: entity.encerradaEm,
			motivoEncerramento: entity.motivoEncerramento,
			updatedAt: new Date(),
		}

		await conn
			.insert(visitaTable)
			.values({
				id: entity.id.value,
				interesseId: entity.interesseId.value,
				clienteId: entity.clienteId.value,
				unidadeId: entity.unidadeId.value,
				corretorId: entity.corretorId?.value ?? null,
				...valores,
			})
			.onConflictDoUpdate({ target: visitaTable.id, set: valores })
	}

	async registrarRemarcacao(remarcacao: Remarcacao, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(visitaHistorico).values(remarcacao)
	}

	async historicoDaVisita(visitaId: string, tx?: Transaction): Promise<Remarcacao[]> {
		const rows = await (tx ?? db)
			.select()
			.from(visitaHistorico)
			.where(eq(visitaHistorico.visitaId, visitaId))
			.orderBy(asc(visitaHistorico.remarcadoEm))

		return rows.map(row => ({
			visitaId: row.visitaId,
			inicioAnterior: row.inicioAnterior,
			fimAnterior: row.fimAnterior,
			inicioNovo: row.inicioNovo,
			fimNovo: row.fimNovo,
			motivo: row.motivo,
			remarcadoPor: row.remarcadoPor,
		}))
	}
}
