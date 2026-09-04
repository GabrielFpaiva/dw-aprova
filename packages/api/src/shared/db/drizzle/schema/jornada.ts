import { index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

/**
 * Estado do onboarding do cliente no app.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase. O acesso é sempre
 * pela API, com a service role.
 */

export const jornada = pgTable(
	'jornada',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id').notNull().unique(),
		estado: varchar('estado', { length: 32 }).notNull(),
		tipoRenda: varchar('tipo_renda', { length: 16 }),
		documentosEnviados: integer('documentos_enviados').notNull().default(0),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('jornada_cliente_id_idx').on(table.clienteId)],
).enableRLS()
