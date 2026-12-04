import { Mensagem } from '@atendimento/entities'
import { AutorMensagem } from '@atendimento/enums'
import { db } from '@shared/db/drizzle'
import { mensagem as mensagemTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, between, desc, eq, inArray, isNull, max, sql } from 'drizzle-orm'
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

	async doBotEntre(
		conversaId: string,
		texto: string,
		de: Date,
		ate: Date,
		tx?: Transaction,
	): Promise<boolean> {
		const [linha] = await (tx ?? db)
			.select({ id: mensagemTable.id })
			.from(mensagemTable)
			.where(
				and(
					eq(mensagemTable.conversaId, conversaId),
					eq(mensagemTable.autor, AutorMensagem.BOT),
					eq(mensagemTable.texto, texto),
					between(mensagemTable.em, de, ate),
				),
			)
			.limit(1)
		return linha !== undefined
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

	async aguardandoResposta(desde: Date, tx?: Transaction): Promise<string[]> {
		const { rows } = await (tx ?? db).execute<{ conversa_id: string }>(sql`
			select conversa_id from (
				select distinct on (conversa_id) conversa_id, autor, em
				from ${mensagemTable} order by conversa_id, ordem desc
			) ultima
			where autor = ${AutorMensagem.PESSOA} and em >= ${desde}
		`)
		return rows.map(linha => linha.conversa_id)
	}
}
