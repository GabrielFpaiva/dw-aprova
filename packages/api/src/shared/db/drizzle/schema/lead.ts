import { index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { usuario } from './usuario'

/**
 * O acompanhamento comercial de um bloqueio.
 *
 * `cliente_id` é unique: o bloqueio só acontece saindo de CPF_INFORMADO e a jornada não
 * volta para lá, então a mesma pessoa não é bloqueada duas vezes.
 *
 * `motivo_liberacao`, `liberado_por` e `liberado_em` são o rastro que a regra de auditoria
 * exige enquanto `EventoAuditoria` não existe. `text` no motivo porque é texto livre que o
 * corretor escreve, e cortar em 255 seria arbitrário.
 */
export const lead = pgTable(
	'lead',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.unique()
			.references(() => cliente.id),
		estado: varchar('estado', { length: 24 }).notNull(),
		motivoLiberacao: text('motivo_liberacao'),
		liberadoPor: uuid('liberado_por').references(() => usuario.id),
		liberadoEm: timestamp('liberado_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('lead_estado_idx').on(table.estado)],
).enableRLS()
