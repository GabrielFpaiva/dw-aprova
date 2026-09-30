import { db } from '@shared/db/drizzle'
import { cliente, ETAPAS_ENCERRADAS, interesse, lead, negociacao, visita } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, count, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { CarteiraDoCorretor, type CarteiraMovida, type ClienteMovido } from './CarteiraDoCorretor'

/** Os estados em que o interesse já acabou — o mesmo `where` do índice único parcial da tabela. */
const INTERESSE_ENCERRADO = ['CONVERTIDO', 'NAO_SELECIONADO'] as const
const ENCERRADAS = [...ETAPAS_ENCERRADAS]
/** Lead que ainda pede atendimento: fora da liberação e da desistência. */
const LEAD_ABERTO = ['NOVO', 'CONTATO_PENDENTE', 'CONTATO_REALIZADO', 'EM_AVALIACAO']
/** Onde a jornada do app termina: a conta nasceu, ou o crédito foi recusado. */
const JORNADA_CONCLUIDA = ['CONTA_CRIADA', 'RECUSADA']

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
			// o lead da captura de que ele é responsável (task 63): sem cliente, ninguém mais o levaria
			contar(
				conn
					.select({ total: count() })
					.from(lead)
					.where(and(eq(lead.responsavelId, corretorId), isNull(lead.clienteId))),
			),
		])
		return partes.reduce((soma, parte) => soma + parte, 0)
	}

	async emAtendimento(corretorIds: string[], tx?: Transaction): Promise<Map<string, number>> {
		const carga = new Map(corretorIds.map(id => [id, 0]))
		if (corretorIds.length === 0) return carga

		const lista = (valores: readonly string[]) =>
			sql.join(
				valores.map(v => sql`${v}`),
				sql`, `,
			)
		const linhas = await (tx ?? db)
			.select({ corretorId: cliente.corretorId, total: count() })
			.from(cliente)
			.where(
				and(
					inArray(cliente.corretorId, corretorIds),
					sql`(
						exists (select 1 from negociacao n where n.cliente_id = ${cliente.id}
							and n.etapa not in (${lista(ENCERRADAS)}))
						or exists (select 1 from interesse i where i.cliente_id = ${cliente.id}
							and i.estado not in (${lista(INTERESSE_ENCERRADO)}))
						or exists (select 1 from lead l where l.cliente_id = ${cliente.id}
							and l.estado in (${lista(LEAD_ABERTO)}))
						or exists (select 1 from jornada j where j.cliente_id = ${cliente.id}
							and j.estado not in (${lista(JORNADA_CONCLUIDA)}))
					)`,
				),
			)
			.groupBy(cliente.corretorId)

		for (const linha of linhas) {
			if (linha.corretorId) carga.set(linha.corretorId, linha.total)
		}
		return carga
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
		const leads = await tx
			.update(lead)
			.set({ responsavelId: destinoId })
			.where(and(eq(lead.responsavelId, origemId), isNull(lead.clienteId)))
			.returning({ id: lead.id })
		return {
			clientes: clientes.length,
			negociacoes: negociacoes.length,
			interesses: interesses.length,
			visitas: visitas.length,
			leads: leads.length,
		}
	}

	async transferirCliente(clienteId: string, destinoId: string, tx: Transaction): Promise<ClienteMovido> {
		const [antes] = await tx
			.select({ corretorId: cliente.corretorId })
			.from(cliente)
			.where(eq(cliente.id, clienteId))
		await tx.update(cliente).set({ corretorId: destinoId }).where(eq(cliente.id, clienteId))
		const negociacoes = await tx
			.update(negociacao)
			.set({ corretorId: destinoId })
			.where(and(eq(negociacao.clienteId, clienteId), notInArray(negociacao.etapa, ENCERRADAS)))
			.returning({ id: negociacao.id })
		const interesses = await tx
			.update(interesse)
			.set({ corretorId: destinoId })
			.where(and(eq(interesse.clienteId, clienteId), notInArray(interesse.estado, [...INTERESSE_ENCERRADO])))
			.returning({ id: interesse.id })
		const visitas = await tx
			.update(visita)
			.set({ corretorId: destinoId })
			.where(and(eq(visita.clienteId, clienteId), eq(visita.estado, 'AGENDADA')))
			.returning({ id: visita.id })
		return {
			deId: antes?.corretorId ?? null,
			negociacoes: negociacoes.length,
			interesses: interesses.length,
			visitas: visitas.length,
		}
	}
}
