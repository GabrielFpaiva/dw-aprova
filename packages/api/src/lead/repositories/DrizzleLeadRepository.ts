import type { EscopoDeClientes } from '@cliente/objects'
import { Lead } from '@lead/entities'
import type { EstadoLead, OrigemDoLead, TriagemDoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
import { db } from '@shared/db/drizzle'
import {
	cliente as clienteTable,
	conversa,
	envioDeLead,
	lead as leadTable,
	notificacao,
	pedidoTitular,
} from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, isNull, ne, or, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ultimoContatoDoLead } from './contatoDoLead'
import { type ApagadoComOLead, type LeadParaApagar, LeadRepository } from './LeadRepository'

type Row = typeof leadTable.$inferSelect

const toEntity = (row: Row): Lead =>
	Lead.restore({
		id: row.id,
		clienteId: row.clienteId,
		estado: row.estado as EstadoLead,
		motivoLiberacao: row.motivoLiberacao,
		liberadoPor: row.liberadoPor,
		liberadoEm: row.liberadoEm,
		origem: row.origem as OrigemDoLead | null,
		observacao: row.observacao,
		campanha: row.campanha,
		anuncio: row.anuncio,
		link: row.link,
		corretorOrigemId: row.corretorOrigemId,
		nome: row.nome,
		telefone: row.telefone,
		responsavelId: row.responsavelId,
		triagem: row.triagem as TriagemDoLead | null,
		triagemDescricao: row.triagemDescricao,
		triadaPor: row.triadaPor,
		triadaEm: row.triadaEm,
		triagemDelegadaA: row.triagemDelegadaA,
		triagemDelegadaEm: row.triagemDelegadaEm,
	})

/**
 * A carteira do lead: a do cliente dele e, no lead da captura (sem cliente), a do responsável que aceitou o
 * envio (task 63). O join com o cliente é `left` por causa do segundo.
 */
const naCarteira = (corretorId: string) =>
	or(
		eq(clienteTable.corretorId, corretorId),
		and(isNull(leadTable.clienteId), eq(leadTable.responsavelId, corretorId)),
	)

/**
 * O que nasce com o lead e não muda (task 60): entra no insert e nunca no `set` do `save`. Ninguém muda a
 * origem, e o contato da captura é o que a pessoa deixou; o cliente, quando vier, tem o dele.
 */
const nascimento = (entity: Lead) => ({
	id: entity.id.value,
	clienteId: entity.clienteId?.value ?? null,
	origem: entity.origem,
	observacao: entity.observacao,
	campanha: entity.campanha,
	anuncio: entity.anuncio,
	link: entity.link,
	corretorOrigemId: entity.corretorOrigemId?.value ?? null,
	nome: entity.nome,
	telefone: entity.telefone,
})

/** A triagem e a delegação (task 62): mudam, ao contrário da origem, mas não são o estado do lead. */
const triagemDe = (entity: Lead) => ({
	triagem: entity.triagem,
	triagemDescricao: entity.triagemDescricao,
	triadaPor: entity.triadaPor?.value ?? null,
	triadaEm: entity.triadaEm,
	triagemDelegadaA: entity.triagemDelegadaA?.value ?? null,
	triagemDelegadaEm: entity.triagemDelegadaEm,
})

@injectable()
export class DrizzleLeadRepository extends LeadRepository {
	/**
	 * `FOR UPDATE` de propósito: esta é a leitura de quem vai mudar o estado do lead, e os
	 * três usecases que a usam fazem ler → transicionar → gravar dentro de uma transação.
	 * Em READ COMMITTED, sem a trava, duas chamadas simultâneas leem o mesmo estado velho,
	 * as duas passam pela transição da entidade, e a segunda gravação apaga a primeira —
	 * inclusive o rastro da liberação, que é o único registro de auditoria que existe hoje.
	 *
	 * Com a trava, a segunda espera a primeira commitar e relê a linha já atualizada, então
	 * quem chegou depois bate na transição inválida em vez de sobrescrever em silêncio.
	 *
	 * A leitura sem intenção de escrever é `findByIdNoEscopo`, que não trava nada. Por isso
	 * o ramo `TODOS` repete a consulta aqui em vez de delegar para ela.
	 */
	async findById(id: string, escopo: EscopoDeClientes, tx?: Transaction): Promise<Lead | null> {
		if (escopo.tipo === 'NENHUM') return null
		/** O correspondente entra depois que a venda começa: lead não é dele. */
		if (escopo.tipo === 'ATRIBUIDOS') return null

		const conn = tx ?? db

		if (escopo.tipo === 'TODOS') {
			const [row] = await conn.select().from(leadTable).where(eq(leadTable.id, id)).limit(1).for('update')
			return row ? toEntity(row) : null
		}

		/**
		 * Mesmo join do `findMany`: a carteira mora no cliente, não no lead. O `of` restringe
		 * a trava às linhas de `lead` — sem ele o Postgres travaria também a linha do cliente,
		 * que ninguém está mudando aqui.
		 */
		const [row] = await conn
			.select({ lead: leadTable })
			.from(leadTable)
			.leftJoin(clienteTable, eq(clienteTable.id, leadTable.clienteId))
			.where(and(eq(leadTable.id, id), naCarteira(escopo.corretorId)))
			.limit(1)
			.for('update', { of: leadTable })
		if (!row) return null

		/**
		 * A carteira de novo, depois da trava, numa consulta nova. Quem esperou a trava do lead recebe a linha
		 * dele relida, mas a do cliente (que ela não trava) segue a de antes da espera: o aceite de um envio
		 * (task 63) trava o lead e dá o cliente a outro corretor sem reescrever o lead, e o corretor antigo
		 * registrava contato ou encerrava com o alcance de antes (review da #189).
		 */
		const [ainda] = await conn
			.select({ id: leadTable.id })
			.from(leadTable)
			.leftJoin(clienteTable, eq(clienteTable.id, leadTable.clienteId))
			.where(and(eq(leadTable.id, id), naCarteira(escopo.corretorId)))
			.limit(1)
		return ainda ? toEntity(row.lead) : null
	}

	async findByIdNoEscopo(id: string, tx?: Transaction): Promise<Lead | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(leadTable).where(eq(leadTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByClienteId(clienteId: string, tx?: Transaction): Promise<Lead | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(leadTable).where(eq(leadTable.clienteId, clienteId)).limit(1)
		return row ? toEntity(row) : null
	}

	override async findByClienteIdForUpdate(clienteId: string, tx: Transaction): Promise<Lead | null> {
		const [row] = await tx
			.select()
			.from(leadTable)
			.where(eq(leadTable.clienteId, clienteId))
			.limit(1)
			.for('update')
		return row ? toEntity(row) : null
	}

	/** Mesma ordem e mesmo desempate de `ClienteRepository.findMany`, pelo mesmo motivo. */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Lead[]> {
		if (escopo.tipo === 'NENHUM') return []
		/** O correspondente entra depois que a venda começa: lead não é dele. */
		if (escopo.tipo === 'ATRIBUIDOS') return []

		const conn = tx ?? db

		if (escopo.tipo === 'TODOS') {
			const rows = await conn
				.select()
				.from(leadTable)
				.orderBy(desc(leadTable.createdAt), asc(leadTable.id))
				.limit(pagina.limite)
				.offset(pagina.offset)
			return rows.map(toEntity)
		}

		/** O escopo do lead é o do cliente dele (ou o responsável, na captura): o filtro vem do join. */
		const rows = await conn
			.select({ lead: leadTable })
			.from(leadTable)
			.leftJoin(clienteTable, eq(clienteTable.id, leadTable.clienteId))
			.where(naCarteira(escopo.corretorId))
			.orderBy(desc(leadTable.createdAt), asc(leadTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		return rows.map(row => toEntity(row.lead))
	}

	/**
	 * Regrava a linha daquele id. O conflito é no id de propósito: aqui é o mesmo lead
	 * mudando de estado. Abrir lead novo é `insertOrFind`, que trata o `cliente_id`.
	 */
	async save(entity: Lead, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			estado: entity.estado,
			motivoLiberacao: entity.motivoLiberacao,
			liberadoPor: entity.liberadoPor?.value ?? null,
			liberadoEm: entity.liberadoEm,
			...triagemDe(entity),
			updatedAt: new Date(),
		}

		/** Origem, observação e contato nascem com o lead e não mudam: entram só no insert, não no `set`. */
		await conn
			.insert(leadTable)
			.values({ ...nascimento(entity), ...valores })
			.onConflictDoUpdate({ target: leadTable.id, set: valores })
	}

	async gravarResponsavel(entity: Lead, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(leadTable)
			.set({ responsavelId: entity.responsavelId?.value ?? null })
			.where(eq(leadTable.id, entity.id.value))
	}

	async salvarTriagem(entity: Lead, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		await conn.update(leadTable).set(triagemDe(entity)).where(eq(leadTable.id, entity.id.value))
	}

	async vincular(entity: Lead, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(leadTable)
			.set({
				clienteId: entity.clienteId?.value ?? null,
				responsavelId: null,
				// o cliente que já tem corretor não recebe o corretor do link como o de origem (review da #194)
				corretorOrigemId: entity.corretorOrigemId?.value ?? null,
			})
			.where(eq(leadTable.id, entity.id.value))
	}

	async fundir(
		mantido: Lead,
		descartadoId: string,
		{ esperaDoDescartado }: { esperaDoDescartado: boolean },
		tx?: Transaction,
	): Promise<void> {
		const conn = tx ?? db
		const { id: _, clienteId: __, ...origemEContato } = nascimento(mantido)
		await conn
			.update(leadTable)
			.set({
				...origemEContato,
				estado: mantido.estado,
				motivoLiberacao: mantido.motivoLiberacao,
				liberadoPor: mantido.liberadoPor?.value ?? null,
				liberadoEm: mantido.liberadoEm,
				responsavelId: null,
				...triagemDe(mantido),
				...(esperaDoDescartado
					? { updatedAt: sql`(select d.updated_at from lead d where d.id = ${descartadoId})` }
					: {}),
			})
			.where(eq(leadTable.id, mantido.id.value))
		// a conversa do atendimento segue a pessoa: sem isto, a FK recusaria apagar o descartado
		await conn.update(conversa).set({ leadId: mantido.id.value }).where(eq(conversa.leadId, descartadoId))
		await conn.delete(leadTable).where(eq(leadTable.id, descartadoId))
	}

	async criadoEm(id: string, tx?: Transaction): Promise<Date | null> {
		const [row] = await (tx ?? db)
			.select({ createdAt: leadTable.createdAt })
			.from(leadTable)
			.where(eq(leadTable.id, id))
		return row?.createdAt ?? null
	}

	/**
	 * O índice parcial arbitra o WhatsApp repetido; o erro dele vira `TELEFONE_DE_OUTRO_LEAD` dentro de um
	 * savepoint, para a transação de quem chama não ficar abortada (a correção é recusada inteira).
	 */
	async existeOutroComTelefone(
		telefone: string,
		excetoId: string | null,
		tx?: Transaction,
	): Promise<boolean> {
		const [linha] = await (tx ?? db)
			.select({ id: leadTable.id })
			.from(leadTable)
			.where(and(eq(leadTable.telefone, telefone), excetoId ? ne(leadTable.id, excetoId) : undefined))
			.limit(1)
		return linha !== undefined
	}

	async gravarContato(entity: Lead, tx?: Transaction): Promise<void> {
		const gravar = (conn: Transaction) =>
			conn
				.update(leadTable)
				.set({ nome: entity.nome, telefone: entity.telefone })
				.where(eq(leadTable.id, entity.id.value))
		try {
			if (tx) await tx.transaction(gravar)
			else await db.transaction(gravar)
		} catch (erro) {
			if (violouUnicidade(erro)) {
				throw new BaseError<ApplicationErrors>('TELEFONE_DE_OUTRO_LEAD', { id: entity.id.value })
			}
			throw erro
		}
	}

	/**
	 * `ON CONFLICT (cliente_id) DO NOTHING` em vez de deixar estourar a violação de
	 * unicidade: quem perde a corrida não devolve linha, e a releitura — que espera a outra
	 * transação terminar — acha o lead que ficou. Sem erro, sem transação abortada.
	 */
	async insertOrFind(entity: Lead, tx?: Transaction): Promise<Lead> {
		const conn = tx ?? db
		const [row] = await conn
			.insert(leadTable)
			.values({
				...nascimento(entity),
				estado: entity.estado,
				motivoLiberacao: entity.motivoLiberacao,
				liberadoPor: entity.liberadoPor?.value ?? null,
				liberadoEm: entity.liberadoEm,
			})
			.onConflictDoNothing({ target: leadTable.clienteId })
			.returning()

		if (row) return toEntity(row)

		const clienteId = entity.clienteId?.value
		const existente = clienteId ? await this.findByClienteId(clienteId, tx) : null
		if (!existente) {
			throw new Error(`lead do cliente ${clienteId ?? '(sem cliente)'} não foi inserido nem encontrado`)
		}
		return existente
	}

	/**
	 * O índice parcial `lead_captura_telefone_unq` arbitra: o mesmo telefone sem cliente entra uma vez, e
	 * o segundo envio (o formulário mandado de novo, a corrida de dois cliques) acha o que ficou. A
	 * releitura acontece depois de a outra transação terminar, como no `insertOrFind`.
	 */
	async capturar(entity: Lead, tx?: Transaction, tentativa = 1): Promise<Lead> {
		const conn = tx ?? db
		const [row] = await conn
			.insert(leadTable)
			.values({
				...nascimento(entity),
				estado: entity.estado,
				// o "Novo lead" sem CPF do corretor nasce com ele de responsável (04/11)
				responsavelId: entity.responsavelId?.value ?? null,
			})
			.onConflictDoNothing({ target: leadTable.telefone, where: isNull(leadTable.clienteId) })
			.returning()
		if (row) return toEntity(row)

		// travado: a fusão (`fundir`) não apaga o lead entre esta leitura e a FK de quem o usa (a conversa da Duda)
		const [existente] = await conn
			.select()
			.from(leadTable)
			.where(and(eq(leadTable.telefone, entity.telefone ?? ''), isNull(leadTable.clienteId)))
			.limit(1)
			.for('no key update')
		if (existente) return toEntity(existente)
		// sumiu enquanto a leitura esperava a trava (fundido no meio): o telefone ficou livre, e a captura nasce agora
		if (tentativa < 2) return this.capturar(entity, tx, tentativa + 1)
		throw new Error('lead da captura não foi inserido nem encontrado')
	}

	async trocarObservacao(id: string, observacao: string, tx?: Transaction): Promise<void> {
		await (tx ?? db).update(leadTable).set({ observacao, updatedAt: new Date() }).where(eq(leadTable.id, id))
	}

	async completarObservacao(id: string, observacao: string, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(leadTable)
			.set({ observacao, updatedAt: new Date() })
			.where(and(eq(leadTable.id, id), isNull(leadTable.observacao)))
	}

	async travarParaApagar(id: string, agora: Date, tx: Transaction): Promise<LeadParaApagar | null> {
		await tx.execute(sql`select id from pedido_titular where lead_id = ${id} order by id for update`)
		const travado = await tx.execute<{ id: string }>(sql`select id from lead where id = ${id} for update`)
		if (travado.rows.length === 0) return null
		// a mensagem que o webhook está gravando entra na conta: ele trava a conversa antes de gravar
		await tx.execute(sql`select id from conversa where lead_id = ${id} order by id for update`)

		const { rows } = await tx.execute<{
			com_cliente: boolean
			ultimo_contato: string
			envio_vivo: boolean
			pedidos_abertos: number
		}>(sql`
			select l.cliente_id is not null as com_cliente,
				${ultimoContatoDoLead(sql`l.id`, sql`l.created_at`)} as ultimo_contato,
				exists (
					select 1 from envio_de_lead e
					where e.lead_id = l.id and e.aceita_em is null and e.recusada_em is null
						and e.expira_em > ${agora.toISOString()}
				) as envio_vivo,
				(select count(*)::int from pedido_titular p
					where p.lead_id = l.id and p.estado not in ('RESPONDIDO', 'RECUSADO')) as pedidos_abertos
			from lead l where l.id = ${id}
		`)
		const linha = rows[0]
		if (!linha) return null
		return {
			comCliente: linha.com_cliente,
			ultimoContato: new Date(linha.ultimo_contato),
			envioVivo: linha.envio_vivo,
			pedidosAbertos: Number(linha.pedidos_abertos),
		}
	}

	async apagarSemCliente(id: string, agora: Date, tx: Transaction): Promise<ApagadoComOLead> {
		const conversas = await tx.delete(conversa).where(eq(conversa.leadId, id)).returning({ id: conversa.id })
		const envios = await tx
			.delete(envioDeLead)
			.where(eq(envioDeLead.leadId, id))
			.returning({ id: envioDeLead.id })
		const notificacoes = await tx
			.delete(notificacao)
			.where(and(eq(notificacao.entidade, 'lead'), eq(notificacao.entidadeId, id)))
			.returning({ id: notificacao.id })
		const pedidos = await tx
			.update(pedidoTitular)
			.set({ leadId: null, titularApagadoEm: agora, updatedAt: agora })
			.where(eq(pedidoTitular.leadId, id))
			.returning({ id: pedidoTitular.id })
		const apagado = await tx
			.delete(leadTable)
			.where(and(eq(leadTable.id, id), isNull(leadTable.clienteId)))
			.returning({ id: leadTable.id })
		if (apagado.length !== 1) throw new Error('só o lead sem cliente sai pela guarda (D-35)')
		return {
			conversas: conversas.length,
			envios: envios.length,
			notificacoes: notificacoes.length,
			pedidos: pedidos.length,
		}
	}
}

/** O `23505` do Postgres, que o Drizzle embrulha no `cause`. */
function violouUnicidade(erro: unknown): boolean {
	const codigo = (e: unknown) => (e as { code?: string } | null)?.code
	return codigo(erro) === '23505' || codigo((erro as { cause?: unknown } | null)?.cause) === '23505'
}
