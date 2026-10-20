import { SessaoDeIdentidade, type SessaoDeIdentidadeProps } from '@identidade/entities'
import { db } from '@shared/db/drizzle'
import { provaDeVida } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, count, desc, eq, gte, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { SessaoDeIdentidadeRepository } from './SessaoDeIdentidadeRepository'

type Linha = typeof provaDeVida.$inferSelect

const daLinha = (l: Linha): SessaoDeIdentidade =>
	SessaoDeIdentidade.restore({
		id: l.id,
		clienteId: l.clienteId,
		sessaoDidit: l.sessaoDidit,
		criadaEm: l.criadaEm,
		consentimentoVersao: l.consentimentoVersao,
		status: l.status as SessaoDeIdentidadeProps['status'],
		resultado: l.resultado as SessaoDeIdentidadeProps['resultado'],
		scores: l.scores ?? null,
		ultimoEventoId: l.ultimoEventoId,
		consultadaEm: l.consultadaEm,
		decididaEm: l.decididaEm,
		apagadaNaDiditEm: l.apagadaNaDiditEm,
	})

@injectable()
export class DrizzleSessaoDeIdentidadeRepository extends SessaoDeIdentidadeRepository {
	async save(sessao: SessaoDeIdentidade, tx?: Transaction): Promise<void> {
		const { id, ...resto } = sessao.props()
		await (tx ?? db)
			.insert(provaDeVida)
			.values({ id, ...resto })
			.onConflictDoUpdate({ target: provaDeVida.id, set: resto })
	}

	async insertIfNew(sessao: SessaoDeIdentidade, tx: Transaction): Promise<boolean> {
		const gravadas = await tx
			.insert(provaDeVida)
			.values(sessao.props())
			.onConflictDoNothing({ target: provaDeVida.sessaoDidit })
			.returning({ id: provaDeVida.id })
		return gravadas.length > 0
	}

	async findBySessaoDidit(sessaoDidit: string, tx?: Transaction): Promise<SessaoDeIdentidade | null> {
		const [l] = await (tx ?? db)
			.select()
			.from(provaDeVida)
			.where(eq(provaDeVida.sessaoDidit, sessaoDidit))
			.limit(1)
		return l ? daLinha(l) : null
	}

	override async findBySessaoDiditForUpdate(
		sessaoDidit: string,
		tx: Transaction,
	): Promise<SessaoDeIdentidade | null> {
		const [l] = await tx
			.select()
			.from(provaDeVida)
			.where(eq(provaDeVida.sessaoDidit, sessaoDidit))
			.limit(1)
			.for('update')
		return l ? daLinha(l) : null
	}

	async findUltimaDoCliente(clienteId: string, tx?: Transaction): Promise<SessaoDeIdentidade | null> {
		const [l] = await (tx ?? db)
			.select()
			.from(provaDeVida)
			.where(eq(provaDeVida.clienteId, clienteId))
			.orderBy(desc(provaDeVida.criadaEm), desc(provaDeVida.id))
			.limit(1)
		return l ? daLinha(l) : null
	}

	async countDoClienteDesde(clienteId: string, desde: Date, tx?: Transaction): Promise<number> {
		const [l] = await (tx ?? db)
			.select({ n: count() })
			.from(provaDeVida)
			.where(and(eq(provaDeVida.clienteId, clienteId), gte(provaDeVida.criadaEm, desde)))
		return l?.n ?? 0
	}

	async findPendentesDeApagar(limite: number, tx?: Transaction): Promise<SessaoDeIdentidade[]> {
		const linhas = await (tx ?? db)
			.select()
			.from(provaDeVida)
			.where(and(isNotNull(provaDeVida.decididaEm), isNull(provaDeVida.apagadaNaDiditEm)))
			// a que foi à Didit há mais tempo primeiro: a exclusão que falhou vai para o fim (review do Codex na #300)
			.orderBy(sql`${provaDeVida.consultadaEm} asc nulls first`, asc(provaDeVida.decididaEm))
			.limit(limite)
		return linhas.map(daLinha)
	}

	async findSemDecisaoAntesDe(antes: Date, limite: number, tx?: Transaction): Promise<SessaoDeIdentidade[]> {
		const linhas = await (tx ?? db)
			.select()
			.from(provaDeVida)
			.where(and(isNull(provaDeVida.decididaEm), lt(provaDeVida.criadaEm, antes)))
			// a que foi à Didit há mais tempo primeiro: a que não decidiu vai para o fim (review do Codex na #300)
			.orderBy(sql`${provaDeVida.consultadaEm} asc nulls first`, asc(provaDeVida.criadaEm))
			.limit(limite)
		return linhas.map(daLinha)
	}
}
