import { Empreendimento, Unidade } from '@estoque/entities'
import type { EstadoUnidade } from '@estoque/enums'
import { db } from '@shared/db/drizzle'
import { empreendimento, unidade, unidadeHistorico } from '@shared/db/drizzle/schema'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, eq, inArray, max, min, ne } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import {
	EmpreendimentoRepository,
	type FaixasDasDisponiveis,
	type FiltroEmpreendimento,
	type FiltroUnidade,
	type UnidadeHistorico,
	UnidadeRepository,
} from './EstoqueRepository'

const toEmpreendimento = (r: typeof empreendimento.$inferSelect) =>
	Empreendimento.restore({
		id: r.id,
		nome: r.nome,
		endereco: r.endereco,
		descricao: r.descricao,
		caracteristicas: r.caracteristicas,
		galeria: r.galeria,
		publicado: r.publicado,
		valor: r.valor,
		parcelaAPartirDe: r.parcelaAPartirDe,
		quartos: r.quartos,
		metragem: r.metragem,
		entrega: r.entrega,
	})
const toUnidade = (r: typeof unidade.$inferSelect) =>
	Unidade.restore({
		id: r.id,
		empreendimentoId: r.empreendimentoId,
		bloco: r.bloco,
		numero: r.numero,
		andar: r.andar,
		planta: r.planta,
		quartos: r.quartos,
		metragem: Number(r.metragem),
		valor: r.valor,
		estado: r.estado as EstadoUnidade,
		motivoBloqueio: r.motivoBloqueio,
	})

@injectable()
export class DrizzleEmpreendimentoRepository extends EmpreendimentoRepository {
	async withTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
		return db.transaction(fn)
	}
	async findById(id: string, tx?: Transaction): Promise<Empreendimento | null> {
		const [r] = await (tx ?? db).select().from(empreendimento).where(eq(empreendimento.id, id)).limit(1)
		return r ? toEmpreendimento(r) : null
	}
	async list(filtro: FiltroEmpreendimento = {}, tx?: Transaction): Promise<Empreendimento[]> {
		const rows = await (tx ?? db)
			.select()
			.from(empreendimento)
			.where(filtro.publicado === undefined ? undefined : eq(empreendimento.publicado, filtro.publicado))
		// um empreendimento que não restaura (o dado do banco fora da regra) sai da lista com um aviso no log, e não
		// derruba a lista inteira: o "PORTO RESORT I" com o CEP nulo dava 500 na vitrine do site (produção, 21/10)
		return rows.flatMap(r => {
			try {
				return [toEmpreendimento(r)]
			} catch (erro) {
				if (!(erro instanceof BaseError && erro.code === 'EMPREENDIMENTO_CORROMPIDO')) throw erro
				// só o id e o motivo: o `details` do erro traz o endereço do imóvel
				const motivo = (erro.details as { motivo?: unknown } | undefined)?.motivo
				console.error('estoque: empreendimento fora da lista, não restaura', {
					empreendimentoId: r.id,
					motivo,
				})
				return []
			}
		})
	}
	async save(e: Empreendimento, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.insert(empreendimento)
			.values({
				id: e.id.value,
				nome: e.nome,
				endereco: e.endereco,
				descricao: e.descricao,
				caracteristicas: e.caracteristicas,
				galeria: e.galeria,
				publicado: e.publicado,
				valor: e.valor,
				...e.informacoes,
			})
			.onConflictDoUpdate({
				target: empreendimento.id,
				set: {
					nome: e.nome,
					endereco: e.endereco,
					descricao: e.descricao,
					caracteristicas: e.caracteristicas,
					galeria: e.galeria,
					publicado: e.publicado,
					valor: e.valor,
					...e.informacoes,
					updatedAt: new Date(),
				},
			})
	}
	async updateMetadata(e: Empreendimento, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(empreendimento)
			.set({
				nome: e.nome,
				endereco: e.endereco,
				descricao: e.descricao,
				caracteristicas: e.caracteristicas,
				galeria: e.galeria,
				valor: e.valor,
				...e.informacoes,
				updatedAt: new Date(),
			})
			.where(eq(empreendimento.id, e.id.value))
	}
	async updatePublicacao(id: string, publicado: boolean, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(empreendimento)
			.set({ publicado, updatedAt: new Date() })
			.where(eq(empreendimento.id, id))
	}
}

@injectable()
export class DrizzleUnidadeRepository extends UnidadeRepository {
	async findById(id: string, tx?: Transaction): Promise<Unidade | null> {
		const [r] = await (tx ?? db).select().from(unidade).where(eq(unidade.id, id)).limit(1)
		return r ? toUnidade(r) : null
	}
	/**
	 * `FOR NO KEY UPDATE`, e não `FOR UPDATE`: serializa com o UPDATE do `EditarUnidade` sem barrar os
	 * INSERTs cujo FK aponta a unidade (histórico, visita, interesse), que tomam KEY SHARE (review da #188).
	 */
	async findByIdTravada(id: string, tx: Transaction): Promise<Unidade | null> {
		const [r] = await tx.select().from(unidade).where(eq(unidade.id, id)).limit(1).for('no key update')
		return r ? toUnidade(r) : null
	}
	async findAVenda(id: string, tx?: Transaction): Promise<Unidade | null> {
		const [r] = await (tx ?? db)
			.select({ unidade })
			.from(unidade)
			.innerJoin(empreendimento, eq(empreendimento.id, unidade.empreendimentoId))
			.where(and(eq(unidade.id, id), eq(empreendimento.publicado, true)))
			.limit(1)
		return r ? toUnidade(r.unidade) : null
	}
	async list(filtro: FiltroUnidade, tx?: Transaction): Promise<Unidade[]> {
		const where = filtro.estado
			? and(eq(unidade.empreendimentoId, filtro.empreendimentoId), eq(unidade.estado, filtro.estado))
			: eq(unidade.empreendimentoId, filtro.empreendimentoId)
		return (await (tx ?? db).select().from(unidade).where(where)).map(toUnidade)
	}
	/** Um `GROUP BY` só, para qualquer número de empreendimentos (review da #178). */
	async faixasDasDisponiveis(
		empreendimentoIds: readonly string[],
		tx?: Transaction,
	): Promise<Map<string, FaixasDasDisponiveis>> {
		if (empreendimentoIds.length === 0) return new Map()
		const linhas = await (tx ?? db)
			.select({
				empreendimentoId: unidade.empreendimentoId,
				quartosDe: min(unidade.quartos),
				quartosAte: max(unidade.quartos),
				metragemDe: min(unidade.metragem),
				metragemAte: max(unidade.metragem),
			})
			.from(unidade)
			.where(and(eq(unidade.estado, 'DISPONIVEL'), inArray(unidade.empreendimentoId, [...empreendimentoIds])))
			.groupBy(unidade.empreendimentoId)
		return new Map(
			linhas.map(l => [
				l.empreendimentoId,
				{
					quartos: { de: Number(l.quartosDe), ate: Number(l.quartosAte) },
					metragem: { de: Number(l.metragemDe), ate: Number(l.metragemAte) },
				},
			]),
		)
	}
	async existsByLocation(
		empreendimentoId: string,
		bloco: string,
		numero: string,
		excludeId?: string,
		tx?: Transaction,
	): Promise<boolean> {
		const where = excludeId
			? and(
					eq(unidade.empreendimentoId, empreendimentoId),
					eq(unidade.bloco, bloco),
					eq(unidade.numero, numero),
					ne(unidade.id, excludeId),
				)
			: and(
					eq(unidade.empreendimentoId, empreendimentoId),
					eq(unidade.bloco, bloco),
					eq(unidade.numero, numero),
				)
		const [row] = await (tx ?? db).select({ id: unidade.id }).from(unidade).where(where).limit(1)
		return row !== undefined
	}
	async save(u: Unidade, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.insert(unidade)
			.values({
				id: u.id.value,
				empreendimentoId: u.empreendimentoId.value,
				bloco: u.bloco,
				numero: u.numero,
				andar: u.andar,
				planta: u.planta,
				quartos: u.quartos,
				metragem: String(u.metragem),
				valor: u.valor,
				estado: u.estado,
				motivoBloqueio: u.motivoBloqueio,
			})
			.onConflictDoUpdate({
				target: unidade.id,
				set: {
					empreendimentoId: u.empreendimentoId.value,
					bloco: u.bloco,
					numero: u.numero,
					andar: u.andar,
					estado: u.estado,
					motivoBloqueio: u.motivoBloqueio,
					planta: u.planta,
					quartos: u.quartos,
					metragem: String(u.metragem),
					valor: u.valor,
					updatedAt: new Date(),
				},
			})
	}
	async updateMetadata(u: Unidade, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(unidade)
			.set({
				empreendimentoId: u.empreendimentoId.value,
				bloco: u.bloco,
				numero: u.numero,
				andar: u.andar,
				planta: u.planta,
				quartos: u.quartos,
				metragem: String(u.metragem),
				valor: u.valor,
				updatedAt: new Date(),
			})
			.where(eq(unidade.id, u.id.value))
	}
	async updateState(
		id: string,
		de: EstadoUnidade,
		para: EstadoUnidade,
		motivoBloqueio: string | null,
		tx?: Transaction,
	): Promise<boolean> {
		const rows = await (tx ?? db)
			.update(unidade)
			.set({ estado: para, motivoBloqueio, updatedAt: new Date() })
			.where(and(eq(unidade.id, id), eq(unidade.estado, de)))
			.returning({ id: unidade.id })
		return rows.length === 1
	}
	async saveHistorico(h: UnidadeHistorico, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.insert(unidadeHistorico)
			.values({ unidadeId: h.unidadeId, de: h.de, para: h.para, motivo: h.motivo, usuarioId: h.usuarioId })
	}
	async listHistorico(id: string, tx?: Transaction): Promise<UnidadeHistorico[]> {
		return (
			await (tx ?? db)
				.select()
				.from(unidadeHistorico)
				.where(eq(unidadeHistorico.unidadeId, id))
				.orderBy(asc(unidadeHistorico.criadoEm), asc(unidadeHistorico.id))
		).map(r => ({ ...r, de: r.de as EstadoUnidade, para: r.para as EstadoUnidade, criadoEm: r.criadoEm }))
	}
	async withTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
		return db.transaction(fn)
	}
}
