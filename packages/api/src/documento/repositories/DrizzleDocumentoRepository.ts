import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, type TipoDocumento } from '@documento/enums'
import { chaveDoPareamento, devolucoesEmAberto } from '@documento/objects'
import { db } from '@shared/db/drizzle'
import { documento as documentoTable, SITUACOES_NAO_VIVAS } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, desc, eq, inArray, isNull, max, notInArray, or } from 'drizzle-orm'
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
		personalizadoId: row.personalizadoId,
		nomePersonalizado: row.nomePersonalizado,
		descricaoPersonalizada: row.descricaoPersonalizada,
		// o estado é final: o último `save` foi o do abandono, e ele grava `updated_at` com `new Date()`
		abandonadoEm: row.situacao === SituacaoDocumento.ABANDONADO ? row.updatedAt : null,
		conferidoPeloCorretorEm: row.conferidoPeloCorretorEm,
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

	async findVivoDaVaga(personalizadoId: string, tx?: Transaction): Promise<Documento | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(documentoTable)
			.where(
				and(
					eq(documentoTable.personalizadoId, personalizadoId),
					notInArray(documentoTable.situacao, NAO_VIVAS),
				),
			)
			.limit(1)
		return row ? toEntity(row) : null
	}

	async ultimaTentativaDaVaga(personalizadoId: string, tx?: Transaction): Promise<number> {
		const conn = tx ?? db
		const [linha] = await conn
			.select({ maior: max(documentoTable.tentativa) })
			.from(documentoTable)
			.where(eq(documentoTable.personalizadoId, personalizadoId))
		return linha?.maior ?? 0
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

	/**
	 * A fila de correções do Hub. O pareamento de devolução e reenvio é `devolucoesEmAberto`, em
	 * TypeScript, sobre a linha do tempo dos clientes das devoluções candidatas — são poucos
	 * documentos por cliente, e é a mesma função que o Mock e as leituras do Hub usam. A página sai
	 * depois do pareamento: paginar antes cortaria devolução aberta.
	 */
	async findDevolvidosEmAberto(
		recorte: RecorteDeDocumentos,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<Documento[]> {
		if (recorteVazio(recorte)) return []

		const conn = tx ?? db
		const candidatas = await conn
			.select()
			.from(documentoTable)
			.where(and(eq(documentoTable.situacao, SituacaoDocumento.DEVOLVIDO), noRecorte(recorte)))
			.orderBy(desc(documentoTable.createdAt), desc(documentoTable.id))
		if (candidatas.length === 0) return []

		const linhaDoTempo = await conn
			.select({
				id: documentoTable.id,
				clienteId: documentoTable.clienteId,
				tipo: documentoTable.tipo,
				personalizadoId: documentoTable.personalizadoId,
				negociacaoId: documentoTable.negociacaoId,
				origem: documentoTable.origem,
				situacao: documentoTable.situacao,
				createdAt: documentoTable.createdAt,
				revisadoEm: documentoTable.revisadoEm,
			})
			.from(documentoTable)
			.where(inArray(documentoTable.clienteId, [...new Set(candidatas.map(c => c.clienteId))]))
		const abertas = devolucoesEmAberto(
			linhaDoTempo.map(l => ({
				id: l.id,
				clienteId: l.clienteId,
				tipo: chaveDoPareamento(l.tipo, l.personalizadoId),
				comNegociacao: l.negociacaoId !== null,
				// o envio do app fecha a devolução da pré-aprovação (task 29, frente 4, P16)
				doApp: l.origem === OrigemDocumento.APP && l.negociacaoId === null,
				situacao: l.situacao as SituacaoDocumento,
				criadoEm: l.createdAt.getTime(),
				devolvidoEm: l.revisadoEm?.getTime() ?? null,
			})),
		)

		return candidatas
			.filter(c => abertas.has(c.id))
			.slice(pagina.offset, pagina.offset + pagina.limite)
			.map(toEntity)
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
			conferidoPeloCorretorEm: entity.conferidoPeloCorretorEm,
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
				personalizadoId: entity.personalizado?.id.value ?? null,
				nomePersonalizado: entity.personalizado?.nome ?? null,
				descricaoPersonalizada: entity.personalizado?.descricao ?? null,
				enviadoEm: entity.enviadoEm,
				/**
				 * `created_at` no relógio da aplicação, o mesmo de `revisado_em` (`Documento.devolver`):
				 * o pareamento de devolução e reenvio compara os dois, e o `defaultNow()` do banco é
				 * outro relógio. Só no insert — o update do upsert não toca.
				 */
				createdAt: new Date(),
				...valores,
			})
			.onConflictDoUpdate({ target: documentoTable.id, set: valores })
	}
}
