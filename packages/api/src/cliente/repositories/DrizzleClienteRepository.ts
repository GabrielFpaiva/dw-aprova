import { Cliente } from '@cliente/entities'
import type { EstadoCivil, TipoRenda } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
import type { EscopoDeClientes } from '@cliente/objects'
import { db } from '@shared/db/drizzle'
import {
	cliente as clienteTable,
	ETAPAS_ENCERRADAS,
	interesse,
	negociacao,
	visita,
} from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, inArray, isNull, lt, notInArray, or } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ClienteRepository } from './ClienteRepository'

type Row = typeof clienteTable.$inferSelect

/**
 * "Negociação ativa" é a negação destas duas etapas — a mesma definição dos índices únicos
 * parciais da tabela, e a única que o módulo `cliente` precisa conhecer de negociação. Vem
 * do schema compartilhado, e não de `@negociacao/enums`: aqui é referência à tabela, não ao
 * módulo, e a dependência entre módulos continua apontando num sentido só.
 */
const TERMINAIS = [...ETAPAS_ENCERRADAS]

const toEntity = (row: Row): Cliente =>
	Cliente.restore({
		id: row.id,
		cpf: row.cpf,
		nome: row.nome,
		email: row.email,
		telefone: row.telefone,
		endereco: row.endereco,
		corretorId: row.corretorId,
		origem: row.origem,
		renda: row.rendaTipo
			? { tipo: row.rendaTipo as TipoRenda, valorMensalCentavos: row.rendaValorCentavos }
			: null,
		estadoCivil: row.estadoCivil as EstadoCivil | null,
		primeiroImovel: row.primeiroImovel,
	})

@injectable()
export class DrizzleClienteRepository extends ClienteRepository {
	async findById(id: string, tx?: Transaction): Promise<Cliente | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(clienteTable).where(eq(clienteTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	override async findByIdForUpdate(id: string, tx: Transaction): Promise<Cliente | null> {
		const [row] = await tx.select().from(clienteTable).where(eq(clienteTable.id, id)).limit(1).for('update')
		return row ? toEntity(row) : null
	}

	override async travar(id: string, tx: Transaction): Promise<void> {
		await tx.select({ id: clienteTable.id }).from(clienteTable).where(eq(clienteTable.id, id)).for('update')
	}

	override async travarSemChave(id: string, tx: Transaction): Promise<void> {
		await tx
			.select({ id: clienteTable.id })
			.from(clienteTable)
			.where(eq(clienteTable.id, id))
			.for('no key update')
	}

	override async findByIdCompartilhado(id: string, tx: Transaction): Promise<Cliente | null> {
		const [row] = await tx.select().from(clienteTable).where(eq(clienteTable.id, id)).limit(1).for('share')
		return row ? toEntity(row) : null
	}

	async findByCpf(cpf: string, tx?: Transaction): Promise<Cliente | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(clienteTable)
			.where(eq(clienteTable.cpf, cpf.replace(/\D/g, '')))
			.limit(1)
		return row ? toEntity(row) : null
	}

	/**
	 * O `id` entra no `ORDER BY` como desempate porque `created_at` empata: dois clientes
	 * criados no mesmo instante ficariam em ordem arbitrária, e ordem arbitrária entre
	 * páginas é o que faz a página 2 repetir ou pular quem estava na 1.
	 */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Cliente[]> {
		/** Sem consulta: o banco não tem o que responder para quem não alcança ninguém. */
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db
		const query = conn
			.select()
			.from(clienteTable)
			.orderBy(desc(clienteTable.createdAt), asc(clienteTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		if (escopo.tipo === 'CARTEIRA') {
			return (await query.where(eq(clienteTable.corretorId, escopo.corretorId))).map(toEntity)
		}

		/**
		 * `IN` sobre as negociações ativas dele, e não `JOIN`: o cliente com duas negociações
		 * ao longo do tempo apareceria duas vezes num join, e a página 2 pularia alguém.
		 */
		if (escopo.tipo === 'ATRIBUIDOS') {
			return (
				await query.where(
					inArray(
						clienteTable.id,
						conn
							.select({ id: negociacao.clienteId })
							.from(negociacao)
							.where(
								and(
									eq(negociacao.correspondenteId, escopo.correspondenteId),
									notInArray(negociacao.etapa, TERMINAIS),
								),
							),
					),
				)
			).map(toEntity)
		}

		return (await query).map(toEntity)
	}

	async findNoEscopo(id: string, escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente | null> {
		const cliente = await this.findById(id, tx)
		if (!cliente) return null

		switch (escopo.tipo) {
			case 'TODOS':
				return cliente
			case 'CARTEIRA':
				return cliente.corretorId?.value === escopo.corretorId ? cliente : null
			/** Alcança pela atribuição viva, não pela carteira: quem responde é a negociação. */
			case 'ATRIBUIDOS': {
				const conn = tx ?? db
				const [linha] = await conn
					.select({ id: negociacao.id })
					.from(negociacao)
					.where(
						and(
							eq(negociacao.clienteId, id),
							eq(negociacao.correspondenteId, escopo.correspondenteId),
							notInArray(negociacao.etapa, TERMINAIS),
						),
					)
					.limit(1)
				return linha ? cliente : null
			}
			case 'NENHUM':
				return null
		}
	}

	/**
	 * Regrava a linha daquele id. O conflito é no id de propósito: aqui é a mesma pessoa
	 * sendo atualizada. Criar cliente novo é `insertOrFind`, que trata o CPF — conflitar no
	 * CPF por aqui sobrescreveria nome, e-mail e telefone de quem já existe com os nulos de
	 * uma entidade recém-criada.
	 */
	async save(entity: Cliente, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			nome: entity.nome,
			email: entity.email,
			telefone: entity.telefone,
			endereco: entity.endereco,
			corretorId: entity.corretorId?.value ?? null,
			rendaTipo: entity.renda?.tipo ?? null,
			rendaValorCentavos: entity.renda?.valorMensalCentavos ?? null,
			estadoCivil: entity.estadoCivil,
			primeiroImovel: entity.primeiroImovel,
			updatedAt: new Date(),
		}

		await conn
			.insert(clienteTable)
			.values({ id: entity.id.value, cpf: entity.cpf.value, origem: entity.origem, ...valores })
			.onConflictDoUpdate({ target: clienteTable.id, set: valores })
	}

	/**
	 * O interesse e a visita copiam o corretor do cliente ao nascer, e é por essa cópia que o corretor
	 * os vê e age (`AvancarInteresse`, a fila dele). O cliente que ficou sem corretor pode já ter
	 * interesse vivo e visita agendada sem dono: eles vão junto, na mesma transação, ou o corretor
	 * novo recebe o cliente sem conseguir tocar no que ele já pediu (review da #83). É o mesmo recorte
	 * da carteira que `TransferirCarteira` move.
	 */
	async atribuirCorretorSeVazio(clienteId: string, corretorId: string, tx: Transaction): Promise<boolean> {
		const linhas = await tx
			.update(clienteTable)
			.set({ corretorId, updatedAt: new Date() })
			.where(and(eq(clienteTable.id, clienteId), isNull(clienteTable.corretorId)))
			.returning({ id: clienteTable.id })
		if (linhas.length === 0) return false

		await tx
			.update(interesse)
			.set({ corretorId, updatedAt: new Date() })
			.where(
				and(
					eq(interesse.clienteId, clienteId),
					isNull(interesse.corretorId),
					notInArray(interesse.estado, ['CONVERTIDO', 'NAO_SELECIONADO']),
				),
			)
		await tx
			.update(visita)
			.set({ corretorId, updatedAt: new Date() })
			.where(and(eq(visita.clienteId, clienteId), isNull(visita.corretorId), eq(visita.estado, 'AGENDADA')))
		return true
	}

	/**
	 * `ON CONFLICT (cpf) DO NOTHING` em vez de deixar estourar a violação de unicidade: o
	 * insert que perde a corrida não devolve linha, e a releitura — que espera a outra
	 * transação terminar — acha o cliente que ficou. Sem erro, sem transação abortada.
	 */
	async insertOrFind(entity: Cliente, tx?: Transaction): Promise<Cliente> {
		const conn = tx ?? db
		const [row] = await conn
			.insert(clienteTable)
			.values({
				id: entity.id.value,
				cpf: entity.cpf.value,
				nome: entity.nome,
				email: entity.email,
				telefone: entity.telefone,
				endereco: entity.endereco,
				corretorId: entity.corretorId?.value ?? null,
				origem: entity.origem,
				rendaTipo: entity.renda?.tipo ?? null,
				rendaValorCentavos: entity.renda?.valorMensalCentavos ?? null,
				estadoCivil: entity.estadoCivil,
				primeiroImovel: entity.primeiroImovel,
			})
			.onConflictDoNothing({ target: clienteTable.cpf })
			.returning()

		if (row) return toEntity(row)

		const existente = await this.findByCpf(entity.cpf.value, tx)
		if (!existente) {
			/**
			 * Inalcançável em READ COMMITTED: a releitura espera a outra transação terminar e
			 * enxerga a linha dela. Em REPEATABLE READ o snapshot é anterior, e aí este
			 * caminho existe — como `BaseError`, para o Router traduzir em vez de virar
			 * `Error` cru com o CPF de alguém na mensagem.
			 */
			throw new BaseError<ApplicationErrors>('CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO')
		}
		return existente
	}

	async registrarAceiteDosTermos(
		clienteId: string,
		aceite: { versao: string; em: Date },
		tx: Transaction,
	): Promise<void> {
		// o desafio mais velho verificado depois do mais novo não volta o aceite no tempo (review do Codex na #272)
		await tx
			.update(clienteTable)
			.set({ termosVersao: aceite.versao, termosAceitosEm: aceite.em, updatedAt: new Date() })
			.where(
				and(
					eq(clienteTable.id, clienteId),
					or(isNull(clienteTable.termosAceitosEm), lt(clienteTable.termosAceitosEm, aceite.em)),
				),
			)
	}
}
