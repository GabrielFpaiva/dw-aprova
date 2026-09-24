import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * Cada consulta de crédito (spec `2026-09-22-consulta-de-credito-design.md`).
 *
 * Sem `cliente_id` de propósito: a consulta é de um CPF, e nasce antes do cliente no cadastro do
 * Hub, para a chamada de rede ficar fora da transação do cadastro. Quem precisa do cliente o acha
 * pelo CPF, que é único em `cliente`.
 *
 * O índice `(cpf, valida_ate)` é a busca da janela de reuso. `FALHOU` é a fila da reconsulta, e
 * existe no máximo uma por CPF — quem consulta de novo atualiza a pendente (`ConsultarCredito`).
 *
 * Retenção: fica enquanto a jornada viver. Na eliminação do titular o CPF é anonimizado, e o
 * pedido de acesso inclui estas linhas (módulo `titular/`).
 */
export const consultaSerasa = pgTable(
	'consulta_serasa',
	{
		id: uuid('id').primaryKey(),
		cpf: varchar('cpf', { length: 11 }).notNull(),
		resultado: varchar('resultado', { length: 16 }).notNull(),
		consultadaEm: timestamp('consultada_em', { withTimezone: true }).notNull(),
		validaAte: timestamp('valida_ate', { withTimezone: true }).notNull(),
		autorId: uuid('autor_id').references(() => usuario.id),
		consentimento: boolean('consentimento'),
		tentativas: integer('tentativas').notNull().default(1),
		erro: text('erro'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('consulta_serasa_cpf_valida_ate_idx').on(table.cpf, table.validaAte),
		check('consulta_serasa_resultado', sql`${table.resultado} in ('LIBERADO', 'BLOQUEADO', 'FALHOU')`),
		check('consulta_serasa_tentativas_positivas', sql`${table.tentativas} >= 1`),
		check('consulta_serasa_cpf_so_digitos', sql`${table.cpf} ~ '^[0-9]{11}$'`),
	],
).enableRLS()
