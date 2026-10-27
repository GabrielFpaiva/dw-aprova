import type { PreferenciaAndar } from '@estoque/enums'
import { Negociacao } from '@negociacao/entities'
import { ETAPAS_TERMINAIS, EtapaNegociacao } from '@negociacao/enums'
import type { EscopoDeNegociacoes } from '@negociacao/objects'
import { db } from '@shared/db/drizzle'
import { negociacao as negociacaoTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, ne, notInArray, type SQL } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type DonoDeNegociacoes, NegociacaoRepository } from './NegociacaoRepository'

type Row = typeof negociacaoTable.$inferSelect

const toEntity = (row: Row): Negociacao =>
	Negociacao.restore({
		id: row.id,
		clienteId: row.clienteId,
		empreendimentoId: row.empreendimentoId,
		preferenciaAndar: row.preferenciaAndar as PreferenciaAndar | null,
		unidadeId: row.unidadeId,
		corretorId: row.corretorId,
		interesseId: row.interesseId,
		correspondenteId: row.correspondenteId,
		etapa: row.etapa as EtapaNegociacao,
		encerradaEm: row.encerradaEm,
		acessoCorretorAte: row.acessoCorretorAte,
		motivoEncerramento: row.motivoEncerramento,
		venda:
			row.vgv !== null && row.contratoAssinadoEm !== null
				? {
						vgv: row.vgv,
						contratoAssinadoEm: row.contratoAssinadoEm,
						comissaoPercentual: row.comissaoPercentual,
						comissao: row.comissao,
						vendedorId: row.vendedorId,
					}
				: null,
	})

/**
 * Vem de `ETAPAS_TERMINAIS`, o mesmo conjunto que `Negociacao.estaAtiva` consulta — e as
 * mesmas duas etapas que os índices únicos parciais excluem. Uma lista, um significado: se
 * uma etapa terminal nova entrar na entidade, ela passa a valer aqui sem precisar lembrar
 * de atualizar uma segunda lista escrita à mão.
 */
const TERMINAIS = [...ETAPAS_TERMINAIS]

@injectable()
export class DrizzleNegociacaoRepository extends NegociacaoRepository {
	async findById(id: string, tx?: Transaction): Promise<Negociacao | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(negociacaoTable).where(eq(negociacaoTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	/** `for update` na linha da negociação. O porquê está no repositório abstrato. */
	async findByIdTravada(id: string, tx: Transaction): Promise<Negociacao | null> {
		const [row] = await tx
			.select()
			.from(negociacaoTable)
			.where(eq(negociacaoTable.id, id))
			.limit(1)
			.for('update')
		return row ? toEntity(row) : null
	}

	async findAtivaDoCliente(clienteId: string, tx?: Transaction): Promise<Negociacao | null> {
		return this.ativa(eq(negociacaoTable.clienteId, clienteId), tx)
	}

	async findUltimaNaoCanceladaDoCliente(clienteId: string, tx?: Transaction): Promise<Negociacao | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(negociacaoTable)
			.where(
				and(eq(negociacaoTable.clienteId, clienteId), ne(negociacaoTable.etapa, EtapaNegociacao.CANCELADA)),
			)
			.orderBy(desc(negociacaoTable.createdAt), asc(negociacaoTable.id))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async existeDoCliente(clienteId: string, tx?: Transaction): Promise<boolean> {
		const [row] = await (tx ?? db)
			.select({ id: negociacaoTable.id })
			.from(negociacaoTable)
			.where(eq(negociacaoTable.clienteId, clienteId))
			.limit(1)
		return row !== undefined
	}

	async findAtivaDaUnidade(unidadeId: string, tx?: Transaction): Promise<Negociacao | null> {
		return this.ativa(eq(negociacaoTable.unidadeId, unidadeId), tx)
	}

	async findMany(escopo: EscopoDeNegociacoes, pagina: Pagina, tx?: Transaction): Promise<Negociacao[]> {
		if (escopo.tipo === 'NENHUMA') return []

		const conn = tx ?? db
		const query = conn
			.select()
			.from(negociacaoTable)
			.orderBy(desc(negociacaoTable.createdAt), asc(negociacaoTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		const rows =
			escopo.tipo === 'DO_CORRETOR'
				? await query.where(eq(negociacaoTable.corretorId, escopo.corretorId))
				: escopo.tipo === 'DO_CORRESPONDENTE'
					? await query.where(eq(negociacaoTable.correspondenteId, escopo.correspondenteId))
					: await query

		return rows.map(toEntity)
	}

	async findIdsDoCorretor(corretorId: string, tx?: Transaction): Promise<string[]> {
		const conn = tx ?? db
		const rows = await conn
			.select({ id: negociacaoTable.id })
			.from(negociacaoTable)
			.where(eq(negociacaoTable.corretorId, corretorId))

		return rows.map(row => row.id)
	}

	async findIdsDoCorrespondente(correspondenteId: string, tx?: Transaction): Promise<string[]> {
		const conn = tx ?? db
		const rows = await conn
			.select({ id: negociacaoTable.id })
			.from(negociacaoTable)
			.where(eq(negociacaoTable.correspondenteId, correspondenteId))

		return rows.map(row => row.id)
	}

	async findClienteIdsComNegociacaoAtiva(dono: DonoDeNegociacoes, tx?: Transaction): Promise<string[]> {
		const conn = tx ?? db
		const rows = await conn
			.select({ clienteId: negociacaoTable.clienteId })
			.from(negociacaoTable)
			.where(
				and(
					dono.tipo === 'DO_CORRETOR'
						? eq(negociacaoTable.corretorId, dono.corretorId)
						: eq(negociacaoTable.correspondenteId, dono.correspondenteId),
					notInArray(negociacaoTable.etapa, TERMINAIS),
				),
			)

		return rows.map(row => row.clienteId)
	}

	async save(entity: Negociacao, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			unidadeId: entity.unidadeId?.value ?? null,
			correspondenteId: entity.correspondenteId?.value ?? null,
			etapa: entity.etapa,
			encerradaEm: entity.encerradaEm,
			acessoCorretorAte: entity.acessoCorretorAte,
			motivoEncerramento: entity.motivoEncerramento,
			contratoAssinadoEm: entity.venda?.contratoAssinadoEm ?? null,
			vgv: entity.venda?.vgv ?? null,
			comissaoPercentual: entity.venda?.comissaoPercentual ?? null,
			comissao: entity.venda?.comissao ?? null,
			vendedorId: entity.venda?.vendedorId ?? null,
			updatedAt: new Date(),
		}

		await conn
			.insert(negociacaoTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				/** Nulo só na de antes, com unidade: o gatilho da 0064 (task 93) o deriva dela. */
				empreendimentoId: entity.empreendimentoId?.value as string,
				preferenciaAndar: entity.preferenciaAndar,
				corretorId: entity.corretorId.value,
				interesseId: entity.interesseId.value,
				...valores,
			})
			.onConflictDoUpdate({ target: negociacaoTable.id, set: valores })
	}

	/**
	 * "Ativa" é a negação dos dois estados terminais, exatamente como nos índices únicos
	 * parciais. Se as duas definições divergirem, o banco recusa gravações que a consulta
	 * dizia serem possíveis.
	 */
	private async ativa(filtro: SQL, tx?: Transaction): Promise<Negociacao | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(negociacaoTable)
			.where(and(filtro, notInArray(negociacaoTable.etapa, TERMINAIS)))
			.limit(1)
		return row ? toEntity(row) : null
	}
}
