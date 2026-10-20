import { db } from '@shared/db/drizzle'
import { notificacao } from '@shared/db/drizzle/schema'
import type { TipoNotificacao } from '@shared/notificacao'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import {
	type ContagemDeNotificacoes,
	type FiltroDeNotificacoes,
	NotificacaoRepository,
	type NotificacaoResumo,
} from './NotificacaoRepository'

@injectable()
export class DrizzleNotificacaoRepository extends NotificacaoRepository {
	async listar(
		destinatarioId: string,
		filtro: FiltroDeNotificacoes,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<NotificacaoResumo[]> {
		const condicoes: SQL[] = [eq(notificacao.destinatarioId, destinatarioId)]
		if (filtro.naoLidas) condicoes.push(isNull(notificacao.lidaEm))
		if (filtro.tipos?.length) condicoes.push(inArray(notificacao.tipo, [...filtro.tipos]))

		const linhas = await (tx ?? db)
			.select()
			.from(notificacao)
			.where(and(...condicoes))
			.orderBy(desc(notificacao.criadaEm), desc(notificacao.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		return linhas.map(linha => ({
			id: linha.id,
			tipo: linha.tipo,
			titulo: linha.titulo,
			descricao: linha.descricao,
			entidade: linha.entidade,
			entidadeId: linha.entidadeId,
			clienteId: linha.clienteId,
			lida: linha.lidaEm !== null,
			criadaEm: linha.criadaEm,
		}))
	}

	async contar(destinatarioId: string, tx?: Transaction): Promise<ContagemDeNotificacoes> {
		const linhas = await (tx ?? db)
			.select({
				tipo: notificacao.tipo,
				total: sql<number>`count(*)`.mapWith(Number),
				naoLidas: sql<number>`count(*) filter (where ${notificacao.lidaEm} is null)`.mapWith(Number),
			})
			.from(notificacao)
			.where(eq(notificacao.destinatarioId, destinatarioId))
			.groupBy(notificacao.tipo)

		const contagem: ContagemDeNotificacoes = { total: 0, naoLidas: 0, porTipo: {}, naoLidasPorTipo: {} }
		for (const linha of linhas) {
			contagem.total += linha.total
			contagem.naoLidas += linha.naoLidas
			contagem.porTipo[linha.tipo] = linha.total
			if (linha.naoLidas > 0) contagem.naoLidasPorTipo[linha.tipo] = linha.naoLidas
		}
		return contagem
	}

	async lidaEm(
		id: string,
		destinatarioId: string,
		tx?: Transaction,
	): Promise<{ lidaEm: Date | null } | null> {
		const [linha] = await (tx ?? db)
			.select({ lidaEm: notificacao.lidaEm })
			.from(notificacao)
			.where(and(eq(notificacao.id, id), eq(notificacao.destinatarioId, destinatarioId)))
		return linha ?? null
	}

	async marcarLida(id: string, destinatarioId: string, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(notificacao)
			.set({ lidaEm: new Date() })
			.where(
				and(
					eq(notificacao.id, id),
					eq(notificacao.destinatarioId, destinatarioId),
					isNull(notificacao.lidaEm),
				),
			)
	}

	async marcarTodasLidas(
		destinatarioId: string,
		filtro: { tipos?: readonly TipoNotificacao[] },
		tx?: Transaction,
	): Promise<number> {
		const condicoes: SQL[] = [eq(notificacao.destinatarioId, destinatarioId), isNull(notificacao.lidaEm)]
		if (filtro.tipos) {
			// a lista vazia não é "sem filtro": o usecase já recusa, e aqui ela não marca nada
			if (filtro.tipos.length === 0) return 0
			condicoes.push(inArray(notificacao.tipo, [...filtro.tipos]))
		}
		const marcadas = await (tx ?? db)
			.update(notificacao)
			.set({ lidaEm: new Date() })
			.where(and(...condicoes))
			.returning({ id: notificacao.id })
		return marcadas.length
	}
}
