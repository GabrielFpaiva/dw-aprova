import { sql } from 'drizzle-orm'
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { unidade } from './estoque'
import { usuario } from './usuario'

export const estadoInteresse = pgEnum('estado_interesse', [
	'RECEBIDO',
	'CONTATO_REALIZADO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
	'CONVERTIDO',
	'NAO_SELECIONADO',
])

/**
 * O que o cliente diz no app ao tocar `Tenho interesse`.
 *
 * Não bloqueia unidade: N interesses convivem sobre a mesma unidade `DISPONIVEL`, e é isso
 * que separa este agregado da negociação. Quem tira a unidade do estoque é `IniciarNegociacao`.
 *
 * O índice único é **parcial**, sobre os estados vivos. Sem o `where`, o cliente que
 * perdeu uma unidade nunca mais poderia demonstrar interesse nela — e o interesse encerrado
 * precisa continuar na tabela, porque é o histórico de atendimento do corretor.
 *
 * `corretor_id` é nulável porque `cliente.corretor_id` é: o interesse pode nascer antes de o
 * cliente ter dono de carteira. Ele é copiado no nascimento e não relido depois — se a
 * carteira for redistribuída, a fila de quem atendeu não se reescreve para trás.
 */
export const interesse = pgTable(
	'interesse',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		unidadeId: uuid('unidade_id')
			.notNull()
			.references(() => unidade.id),
		corretorId: uuid('corretor_id').references(() => usuario.id),
		estado: estadoInteresse('estado').notNull().default('RECEBIDO'),
		observacao: text('observacao'),
		encerradoEm: timestamp('encerrado_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('interesse_cliente_unidade_ativo_unico')
			.on(table.clienteId, table.unidadeId)
			.where(sql`${table.estado} not in ('CONVERTIDO', 'NAO_SELECIONADO')`),
		index('interesse_unidade_idx').on(table.unidadeId),
		index('interesse_corretor_idx').on(table.corretorId),
	],
).enableRLS()
