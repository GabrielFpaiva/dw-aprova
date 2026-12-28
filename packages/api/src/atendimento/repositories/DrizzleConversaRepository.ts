import { Conversa } from '@atendimento/entities'
import type { Canal, EstadoConversa } from '@atendimento/enums'
import { db } from '@shared/db/drizzle'
import { conversa as conversaTable, eventoAuditoria, lead as leadTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ConversaRepository, type PassagemParaAEquipe } from './ConversaRepository'

type Row = typeof conversaTable.$inferSelect

const toEntity = (row: Row): Conversa =>
	Conversa.restore({
		id: row.id,
		canal: row.canal as Canal,
		contato: row.contato,
		estado: row.estado as EstadoConversa,
		qualificacao: {
			rendaCentavos: row.rendaCentavos,
			fgts: row.fgts,
			carteiraAssinada: row.carteiraAssinada,
			restricaoNoNome: row.restricaoNoNome,
			nome: row.nome,
			telefone: row.telefone,
			interesse: row.interesse,
		},
		tentativasSemResposta: row.tentativasSemResposta,
		comPessoaDesde: row.comPessoaDesde,
		anuncioId: row.anuncioId,
		anuncioTitulo: row.anuncioTitulo,
		leadId: row.leadId,
		chamadoEm: row.chamadoEm,
		chamadoMotivo: row.chamadoMotivo,
		perfilNome: row.perfilNome,
		perfilUsername: row.perfilUsername,
	})

/** O que muda depois da abertura; canal e contato nascem com a conversa. */
const mutaveis = (entity: Conversa) => {
	const { id: _id, canal: _canal, contato: _contato, qualificacao, ...resto } = entity.props()
	return { ...resto, ...qualificacao, updatedAt: new Date() }
}

const linha = (entity: Conversa) => {
	const { id, canal, contato } = entity.props()
	return { id, canal, contato, ...mutaveis(entity) }
}

const doContato = (canal: Canal, contato: string) =>
	and(eq(conversaTable.canal, canal), eq(conversaTable.contato, contato))

@injectable()
export class DrizzleConversaRepository extends ConversaRepository {
	async findById(id: string, tx?: Transaction): Promise<Conversa | null> {
		const [row] = await (tx ?? db).select().from(conversaTable).where(eq(conversaTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByContato(canal: Canal, contato: string, tx?: Transaction): Promise<Conversa | null> {
		const [row] = await (tx ?? db).select().from(conversaTable).where(doContato(canal, contato)).limit(1)
		return row ? toEntity(row) : null
	}

	override async findByContatoForUpdate(
		canal: Canal,
		contato: string,
		tx: Transaction,
	): Promise<Conversa | null> {
		const [row] = await tx
			.select()
			.from(conversaTable)
			.where(doContato(canal, contato))
			.limit(1)
			.for('update')
		return row ? toEntity(row) : null
	}

	async save(entity: Conversa, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.insert(conversaTable)
			.values(linha(entity))
			.onConflictDoUpdate({ target: conversaTable.id, set: mutaveis(entity) })
	}

	async abrirSeAusente(entity: Conversa, tx: Transaction): Promise<boolean> {
		const linhas = await tx
			.insert(conversaTable)
			.values(linha(entity))
			.onConflictDoNothing({ target: [conversaTable.canal, conversaTable.contato] })
			.returning({ id: conversaTable.id })
		return linhas.length > 0
	}

	async passagensDesde(desde: Date): Promise<PassagemParaAEquipe[]> {
		const { rows } = await db.execute<{ conversa_id: string; desde: string; motivo: string }>(sql`
			select entidade_id as conversa_id, dados -> 'passagem' ->> 'desde' as desde, dados -> 'passagem' ->> 'motivo' as motivo
			from ${eventoAuditoria}
			where acao = 'responder' and em >= ${desde} and dados ? 'passagem'
				and (dados -> 'passagem' ->> 'desde')::timestamptz >= ${desde}
		`)
		return rows.map(linha => ({
			conversaId: linha.conversa_id,
			desde: new Date(linha.desde),
			motivo: linha.motivo,
		}))
	}

	async apagarDoTitular(
		titular: { clienteId: string } | { leadId: string },
		tx: Transaction,
	): Promise<number> {
		const doTitular =
			'leadId' in titular ? eq(leadTable.id, titular.leadId) : eq(leadTable.clienteId, titular.clienteId)
		const apagadas = await tx
			.delete(conversaTable)
			.where(inArray(conversaTable.leadId, tx.select({ id: leadTable.id }).from(leadTable).where(doTitular)))
			.returning({ id: conversaTable.id })
		return apagadas.length
	}

	async apagar(id: string, tx: Transaction): Promise<void> {
		await tx.delete(conversaTable).where(eq(conversaTable.id, id))
	}
}
