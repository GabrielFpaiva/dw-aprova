import { Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal } from '@atendimento/enums'
import { db } from '@shared/db/drizzle'
import { conversa as conversaTable, mensagem as mensagemTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, between, count, desc, eq, gte, inArray, isNull, lt, max, or, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { MensagemRepository } from './MensagemRepository'

@injectable()
export class DrizzleMensagemRepository extends MensagemRepository {
	async registrar(entity: Mensagem, tx?: Transaction): Promise<boolean> {
		const linhas = await (tx ?? db)
			.insert(mensagemTable)
			.values(entity.props())
			.onConflictDoNothing({ target: mensagemTable.idExterno })
			.returning({ id: mensagemTable.id })
		return linhas.length > 0
	}

	async recentes(conversaId: string, limite: number, tx?: Transaction): Promise<Mensagem[]> {
		const rows = await (tx ?? db)
			.select()
			.from(mensagemTable)
			.where(eq(mensagemTable.conversaId, conversaId))
			.orderBy(desc(mensagemTable.ordem))
			.limit(limite)
		return rows.reverse().map(row => Mensagem.restore({ ...row, autor: row.autor as AutorMensagem }))
	}

	async peloMid(
		conversaId: string,
		mid: string,
		tx?: Transaction,
	): Promise<{ id: string; autor: AutorMensagem } | null> {
		const [linha] = await (tx ?? db)
			.select({ id: mensagemTable.id, autor: mensagemTable.autor })
			.from(mensagemTable)
			.where(
				and(
					eq(mensagemTable.conversaId, conversaId),
					or(eq(mensagemTable.idExterno, mid), eq(mensagemTable.ecoMid, mid)),
				),
			)
			.limit(1)
		return linha ? { id: linha.id, autor: linha.autor as AutorMensagem } : null
	}

	async doBotSemEco(conversaId: string, de: Date, ate: Date, tx?: Transaction): Promise<Mensagem[]> {
		const rows = await (tx ?? db)
			.select()
			.from(mensagemTable)
			.where(
				and(
					eq(mensagemTable.conversaId, conversaId),
					eq(mensagemTable.autor, AutorMensagem.BOT),
					isNull(mensagemTable.ecoMid),
					between(mensagemTable.em, de, ate),
				),
			)
			.orderBy(mensagemTable.ordem)
		return rows.map(row => Mensagem.restore({ ...row, autor: row.autor as AutorMensagem }))
	}

	async casarComEco(id: string, mid: string, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(mensagemTable)
			.set({ ecoMid: mid })
			.where(and(eq(mensagemTable.id, id), isNull(mensagemTable.ecoMid)))
	}

	async confirmarEnvio(id: string, mid: string, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(mensagemTable)
			.set({ idExterno: mid })
			.where(and(eq(mensagemTable.id, id), isNull(mensagemTable.idExterno)))
	}

	async apagar(ids: string[], tx?: Transaction): Promise<void> {
		if (ids.length === 0) return
		await (tx ?? db).delete(mensagemTable).where(inArray(mensagemTable.id, ids))
	}

	async ultimaDaPessoa(conversaId: string, tx?: Transaction): Promise<Date | null> {
		const [linha] = await (tx ?? db)
			.select({ em: max(mensagemTable.em) })
			.from(mensagemTable)
			.where(and(eq(mensagemTable.conversaId, conversaId), eq(mensagemTable.autor, AutorMensagem.PESSOA)))
		return linha?.em ?? null
	}

	async respostasDoBotDesde(conversaId: string, desde: Date, tx?: Transaction): Promise<number> {
		const resultado = await (tx ?? db).execute<{ respostas: number }>(sql`
			select count(*)::int as respostas from (
				select autor, em, lag(autor) over (order by ordem) as anterior
				from ${mensagemTable} where conversa_id = ${conversaId}
			) m
			where autor = ${AutorMensagem.BOT} and anterior is distinct from ${AutorMensagem.BOT} and em >= ${desde}
		`)
		return resultado.rows[0]?.respostas ?? 0
	}

	async daPessoaNosCanais(canais: readonly Canal[], desde: Date, tx?: Transaction): Promise<number> {
		const [linha] = await (tx ?? db)
			.select({ quantas: count() })
			.from(mensagemTable)
			.innerJoin(conversaTable, eq(conversaTable.id, mensagemTable.conversaId))
			.where(
				and(
					inArray(conversaTable.canal, [...canais]),
					eq(mensagemTable.autor, AutorMensagem.PESSOA),
					gte(mensagemTable.em, desde),
				),
			)
		return linha?.quantas ?? 0
	}

	async aguardandoResposta(desde: Date, tx?: Transaction): Promise<string[]> {
		const { rows } = await (tx ?? db).execute<{ conversa_id: string }>(sql`
			select conversa_id from (
				select distinct on (conversa_id) conversa_id, autor, em
				from ${mensagemTable} order by conversa_id, ordem desc
			) ultima
			join ${conversaTable} v on v.id = ultima.conversa_id
			where autor = ${AutorMensagem.PESSOA} and em >= ${desde} and v.canal = ${Canal.INSTAGRAM}
		`)
		return rows.map(linha => linha.conversa_id)
	}

	async apagarAntesDe(conversaId: string, antesDe: Date, tx?: Transaction): Promise<number> {
		const apagadas = await (tx ?? db)
			.delete(mensagemTable)
			.where(and(eq(mensagemTable.conversaId, conversaId), lt(mensagemTable.em, antesDe)))
			.returning({ id: mensagemTable.id })
		return apagadas.length
	}

	async botJaDisse(conversaId: string, trecho: string, tx?: Transaction): Promise<boolean> {
		const [linha] = await (tx ?? db)
			.select({ id: mensagemTable.id })
			.from(mensagemTable)
			.where(
				and(
					eq(mensagemTable.conversaId, conversaId),
					eq(mensagemTable.autor, AutorMensagem.BOT),
					// `strpos`, e não `like`: no trecho, `%` e `_` são letras
					sql`strpos(${mensagemTable.texto}, ${trecho}) > 0`,
				),
			)
			.limit(1)
		return linha !== undefined
	}
}
