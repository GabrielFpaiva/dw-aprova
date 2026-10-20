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
		return (await this.tamanhosPorCorretor([corretorId], tx)).get(corretorId) ?? 0
	}

	/**
	 * Uma régua só para o `tamanho` e para a D03 (task 26): clientes, negociações ativas, interesses vivos,
	 * visitas agendadas e os leads da captura sem cliente de que cada um é responsável, somados.
	 */
	async tamanhosPorCorretor(corretorIds: string[], tx?: Transaction): Promise<Map<string, number>> {
		const tamanhos = new Map(corretorIds.map(id => [id, 0]))
		if (corretorIds.length === 0) return tamanhos
		const conn = tx ?? db
		const somar = async (consulta: Promise<{ id: string | null; total: number }[]>) => {
			for (const { id, total } of await consulta) if (id) tamanhos.set(id, (tamanhos.get(id) ?? 0) + total)
		}
		await Promise.all([
			somar(
				conn
					.select({ id: cliente.corretorId, total: count() })
					.from(cliente)
					.where(inArray(cliente.corretorId, corretorIds))
					.groupBy(cliente.corretorId),
			),
			somar(
				conn
					.select({ id: negociacao.corretorId, total: count() })
					.from(negociacao)
					.where(and(inArray(negociacao.corretorId, corretorIds), notInArray(negociacao.etapa, ENCERRADAS)))
					.groupBy(negociacao.corretorId),
			),
			somar(
				conn
					.select({ id: interesse.corretorId, total: count() })
					.from(interesse)
					.where(
						and(
							inArray(interesse.corretorId, corretorIds),
							notInArray(interesse.estado, [...INTERESSE_ENCERRADO]),
						),
					)
					.groupBy(interesse.corretorId),
			),
			somar(
				conn
					.select({ id: visita.corretorId, total: count() })
					.from(visita)
					.where(and(inArray(visita.corretorId, corretorIds), eq(visita.estado, 'AGENDADA')))
					.groupBy(visita.corretorId),
			),
			// o lead da captura de que ele é responsável (task 63): sem cliente, ninguém mais o levaria
			somar(
				conn
					.select({ id: lead.responsavelId, total: count() })
					.from(lead)
					.where(and(inArray(lead.responsavelId, corretorIds), isNull(lead.clienteId)))
					.groupBy(lead.responsavelId),
			),
		])
		return tamanhos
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
		// o `updated_at` anda junto: a Minha compra do app o mostra com o corretor novo (review da #289)
		const negociacoes = await tx
			.update(negociacao)
			.set({ corretorId: destinoId, updatedAt: new Date() })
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
			.set({ corretorId: destinoId, updatedAt: new Date() })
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
