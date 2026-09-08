import { integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

/**
 * Estado do onboarding do cliente no app.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase. O acesso é sempre
 * pela API, com a service role.
 */

export const jornada = pgTable('jornada', {
	id: uuid('id').primaryKey(),
	// `unique()` já cria o btree que a busca por cliente usa, e é ele que arbitra duas
	// requisições simultâneas de `IniciarJornada`. Um `index()` à parte só custaria
	// escrita e espaço.
	clienteId: uuid('cliente_id').notNull().unique(),
	estado: varchar('estado', { length: 32 }).notNull(),
	tipoRenda: varchar('tipo_renda', { length: 16 }),
	documentosEnviados: integer('documentos_enviados').notNull().default(0),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()
