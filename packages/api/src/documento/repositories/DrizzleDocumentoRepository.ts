import { Documento } from '@documento/entities'
import type { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { SituacaoDocumento } from '@documento/enums'
import { db } from '@shared/db/drizzle'
import { documento as documentoTable, SITUACOES_NAO_VIVAS } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, desc, eq, gt, inArray, isNull, max, notExists, notInArray, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { injectable } from 'tsyringe-neo'
import { DocumentoRepository, type RecorteDeDocumentos } from './DocumentoRepository'

type Row = typeof documentoTable.$inferSelect

const toEntity = (row: Row): Documento =>
	Documento.restore({
		id: row.id,
		clienteId: row.clienteId,
		negociacaoId: row.negociacaoId,
		tipo: row.tipo as TipoDocumento,
		origem: row.origem as OrigemDocumento,
		situacao: row.situacao as SituacaoDocumento,
		nomeArquivo: row.nomeArquivo,
		contentType: row.contentType,
		tamanhoBytes: row.tamanhoBytes,
		tentativa: row.tentativa,
		anexadoPor: row.anexadoPor,
		revisadoPor: row.revisadoPor,
		revisadoEm: row.revisadoEm,
		motivoDevolucao: row.motivoDevolucao,
		enviadoEm: row.enviadoEm,
	})

/**
 * Vem de `SITUACOES_NAO_VIVAS`, o mesmo conjunto que monta o índice único parcial. Uma
 * lista, um significado — ver o comentário em `schema/documento.ts`.
 */
const NAO_VIVAS = [...SITUACOES_NAO_VIVAS]

/**
 * `eq(coluna, null)` não vira `is null` no Drizzle — vira `= null`, sempre falso. `null` é o
 * caso real do onboarding, não uma borda: precisa do seu próprio ramo.
 */
const daNegociacao = (negociacaoId: string | null) =>
	negociacaoId === null ? isNull(documentoTable.negociacaoId) : eq(documentoTable.negociacaoId, negociacaoId)

/** Recorte sem nenhum id: a fila é vazia, e não se pergunta ao banco. */
const recorteVazio = (recorte: RecorteDeDocumentos) =>
	recorte.negociacaoIds.length === 0 && recorte.clienteIdsDoOnboarding.length === 0

/**
 * Os dois ramos de `RecorteDeDocumentos`. O ramo sem ids fica de fora do `or` — `inArray` com
 * lista vazia não é o "nenhum" que a fila quer dizer em todas as versões do Drizzle.
 */
const noRecorte = (recorte: RecorteDeDocumentos) =>
	or(
		recorte.negociacaoIds.length > 0
			? inArray(documentoTable.negociacaoId, [...recorte.negociacaoIds])
			: undefined,
		recorte.clienteIdsDoOnboarding.length > 0
			? and(
					isNull(documentoTable.negociacaoId),
					inArray(documentoTable.clienteId, [...recorte.clienteIdsDoOnboarding]),
				)
			: undefined,
	)

/** O que "chegou depois" e fecha a correção: o arquivo novo chegou à revisão, ou além dela. */
const FECHAM_A_CORRECAO = [
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
	SituacaoDocumento.DEVOLVIDO,
]

const posterior = alias(documentoTable, 'posterior')

@injectable()
export class DrizzleDocumentoRepository extends DocumentoRepository {
	async findById(id: string, tx?: Transaction): Promise<Documento | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(documentoTable).where(eq(documentoTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	override async findByIdForUpdate(id: string, tx: Transaction): Promise<Documento | null> {
		const [row] = await tx
			.select()
			.from(documentoTable)
			.where(eq(documentoTable.id, id))
			.limit(1)
			.for('update')
		return row ? toEntity(row) : null
	}

	async findVivoDoTipo(
		clienteId: string,
		tipo: TipoDocumento,
		negociacaoId: string | null,
		tx?: Transaction,
	): Promise<Documento | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(documentoTable)
			.where(
				and(
					eq(documentoTable.clienteId, clienteId),
					eq(documentoTable.tipo, tipo),
					daNegociacao(negociacaoId),
					notInArray(documentoTable.situacao, NAO_VIVAS),
				),
			)
			.limit(1)

		return row ? toEntity(row) : null
	}

	async findDoCliente(clienteId: string, tx?: Transaction): Promise<Documento[]> {
		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(documentoTable)
			.where(eq(documentoTable.clienteId, clienteId))
			.orderBy(desc(documentoTable.createdAt), desc(documentoTable.id))

		return rows.map(toEntity)
	}

	/** A fila de revisão (C03). Sem recorte, a do administrador geral. */
	async findPorSituacao(
		situacoes: SituacaoDocumento[],
		pagina: Pagina,
		tx?: Transaction,
		recorte?: RecorteDeDocumentos,
	): Promise<Documento[]> {
		if (situacoes.length === 0 || (recorte && recorteVazio(recorte))) return []

		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(documentoTable)
			.where(and(inArray(documentoTable.situacao, situacoes), recorte ? noRecorte(recorte) : undefined))
			.orderBy(desc(documentoTable.createdAt), desc(documentoTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		return rows.map(toEntity)
	}

	/** A fila de correções do Hub. O porquê de "em aberto" está no repositório abstrato. */
	async findDevolvidosEmAberto(
		recorte: RecorteDeDocumentos,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<Documento[]> {
		if (recorteVazio(recorte)) return []

		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(documentoTable)
			.where(
				and(
					eq(documentoTable.situacao, SituacaoDocumento.DEVOLVIDO),
					noRecorte(recorte),
					notExists(
						conn
							.select({ id: posterior.id })
							.from(posterior)
							.where(
								and(
									eq(posterior.clienteId, documentoTable.clienteId),
									eq(posterior.tipo, documentoTable.tipo),
									gt(posterior.createdAt, documentoTable.createdAt),
									inArray(posterior.situacao, FECHAM_A_CORRECAO),
								),
							),
					),
				),
			)
			.orderBy(desc(documentoTable.createdAt), desc(documentoTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		return rows.map(toEntity)
	}

	/** `max(tentativa)` sobre o par inteiro, devolvidos inclusive, e `0` quando não há nenhum. */
	async ultimaTentativa(
		clienteId: string,
		tipo: TipoDocumento,
		negociacaoId: string | null,
		tx?: Transaction,
	): Promise<number> {
		const conn = tx ?? db
		const [linha] = await conn
			.select({ maior: max(documentoTable.tentativa) })
			.from(documentoTable)
			.where(
				and(
					eq(documentoTable.clienteId, clienteId),
					eq(documentoTable.tipo, tipo),
					daNegociacao(negociacaoId),
				),
			)

		return linha?.maior ?? 0
	}

	async save(entity: Documento, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			situacao: entity.situacao,
			revisadoPor: entity.revisadoPor?.value ?? null,
			revisadoEm: entity.revisadoEm,
			motivoDevolucao: entity.motivoDevolucao,
			updatedAt: new Date(),
		}

		await conn
			.insert(documentoTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				negociacaoId: entity.negociacaoId?.value ?? null,
				tipo: entity.tipo,
				origem: entity.origem,
				nomeArquivo: entity.nomeArquivo,
				contentType: entity.contentType,
				tamanhoBytes: entity.tamanhoBytes,
				tentativa: entity.tentativa,
				anexadoPor: entity.anexadoPor?.value ?? null,
				enviadoEm: entity.enviadoEm,
				...valores,
			})
			.onConflictDoUpdate({ target: documentoTable.id, set: valores })
	}
}
