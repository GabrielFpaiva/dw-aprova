import { integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'

/**
 * Estado do onboarding do cliente no app.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase. O acesso é sempre
 * pela API, com a service role.
 *
 * `cliente_id` aponta para `cliente` desde a migration 0007. Antes disso era uuid solto,
 * porque o agregado `Cliente` ainda não existia.
 */
export const jornada = pgTable('jornada', {
	id: uuid('id').primaryKey(),
	// `unique()` já cria o btree que a busca por cliente usa, e é ele que arbitra duas
	// requisições simultâneas de `IniciarJornada`. Um `index()` à parte só custaria
	// escrita e espaço.
	clienteId: uuid('cliente_id')
		.notNull()
		.unique()
		.references(() => cliente.id),
	estado: varchar('estado', { length: 32 }).notNull(),
	tipoRenda: varchar('tipo_renda', { length: 16 }),
	documentosEnviados: integer('documentos_enviados').notNull().default(0),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()
