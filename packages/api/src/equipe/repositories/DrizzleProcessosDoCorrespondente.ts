import type { ApplicationErrors } from '@equipe/errors'
import { ETAPAS_TERMINAIS } from '@negociacao/enums'
import { db } from '@shared/db/drizzle'
import { negociacao } from '@shared/db/drizzle/schema'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, count, eq, inArray, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type MovimentoDeProcesso, ProcessosDoCorrespondente } from './ProcessosDoCorrespondente'

/**
 * O processo do correspondente, hoje, é a negociação atribuída a ele.
 *
 * Até a sprint passada isto respondia carga zero, porque nenhuma tabela guardava processo.
 * Com `negociacao` existindo, a contagem passa a sair daqui — e continua sendo **contagem
 * derivada**, nunca coluna: contador denormalizado em `usuario` divergiria da fonte no
 * primeiro erro de transação, e a divergência apareceria como distribuição injusta.
 *
 * A carga continua sendo a negociação: a atribuição já cria trabalho antes de abrir
 * processo bancário. Ver seção 5 de docs/superpowers/specs/2026-09-17-financiamento-caixa-design.md.
 */
const TERMINAIS = [...ETAPAS_TERMINAIS]

@injectable()
export class DrizzleProcessosDoCorrespondente extends ProcessosDoCorrespondente {
	async contarAbertosPorCorrespondente(ids: string[], tx?: Transaction): Promise<Map<string, number>> {
		/** Todo id pedido volta no mapa, com zero quando não tem nenhuma. */
		const carga = new Map(ids.map(id => [id, 0]))
		if (ids.length === 0) return carga

		const conn = tx ?? db
		const linhas = await conn
			.select({ correspondenteId: negociacao.correspondenteId, total: count() })
			.from(negociacao)
			.where(and(inArray(negociacao.correspondenteId, ids), notInArray(negociacao.etapa, TERMINAIS)))
			.groupBy(negociacao.correspondenteId)

		for (const linha of linhas) {
			if (linha.correspondenteId) carga.set(linha.correspondenteId, linha.total)
		}

		return carga
	}

	async listarAbertosDe(correspondenteId: string, tx?: Transaction): Promise<string[]> {
		const conn = tx ?? db
		const linhas = await conn
			.select({ id: negociacao.id })
			.from(negociacao)
			.where(and(eq(negociacao.correspondenteId, correspondenteId), notInArray(negociacao.etapa, TERMINAIS)))
			.orderBy(negociacao.id)
		return linhas.map(l => l.id)
	}

	async transferirDaOrigem(
		origemId: string,
		destinoId: string,
		tx: Transaction,
	): Promise<MovimentoDeProcesso[]> {
		/**
		 * `for update`: a linha que outra transação está mudando espera o commit dela e é reavaliada pelo
		 * `where`; se deixou de ser da origem, fica de fora. O `update` repete a condição da origem.
		 */
		const linhas = await tx
			.select({ id: negociacao.id })
			.from(negociacao)
			.where(and(eq(negociacao.correspondenteId, origemId), notInArray(negociacao.etapa, TERMINAIS)))
			.orderBy(negociacao.id)
			.for('update')
		const ids = linhas.map(l => l.id)
		if (ids.length === 0) return []
		await tx
			.update(negociacao)
			.set({ correspondenteId: destinoId, updatedAt: new Date() })
			.where(and(inArray(negociacao.id, ids), eq(negociacao.correspondenteId, origemId)))
		return ids.map(processoId => ({ processoId, origemId }))
	}

	/**
	 * Valida o lote inteiro antes de mover qualquer coisa, e move tudo num `UPDATE` só. Lote
	 * parcial deixaria a carga inconsistente sem como reconstruir quem estava com o quê.
	 */
	async transferir(
		processoIds: string[],
		destinoId: string,
		tx?: Transaction,
		esperadoId?: string | null,
	): Promise<MovimentoDeProcesso[]> {
		if (processoIds.length === 0) return []

		const conn = tx ?? db
		const consulta = conn
			.select({ id: negociacao.id, correspondenteId: negociacao.correspondenteId })
			.from(negociacao)
			.where(and(inArray(negociacao.id, processoIds), notInArray(negociacao.etapa, TERMINAIS)))
			.orderBy(negociacao.id)
		// com o esperado, as linhas travam na ordem do id antes da conferência (revisão da #441)
		const encontradas = esperadoId !== undefined ? await consulta.for('update') : await consulta

		if (encontradas.length !== processoIds.length) {
			const achados = new Set(encontradas.map(linha => linha.id))
			const faltando = processoIds.find(id => !achados.has(id))
			throw new BaseError<ApplicationErrors>('PROCESSO_NAO_ENCONTRADO', { processoId: faltando })
		}
		const mudou =
			esperadoId !== undefined ? encontradas.find(l => l.correspondenteId !== esperadoId) : undefined
		if (mudou)
			throw new BaseError<ApplicationErrors>('CORRESPONDENTE_MUDOU', {
				processoId: mudou.id,
				atual: mudou.correspondenteId,
			})

		await conn
			.update(negociacao)
			.set({ correspondenteId: destinoId, updatedAt: new Date() })
			.where(inArray(negociacao.id, processoIds))

		return encontradas.map(linha => ({
			processoId: linha.id,
			origemId: linha.correspondenteId,
		}))
	}
}
