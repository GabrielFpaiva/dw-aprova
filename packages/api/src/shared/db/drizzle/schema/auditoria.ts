import { index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * O rastro de cada vez que o `Handler` recusou um papel — o que sustenta o aviso da tela 05
 * ("Sem permissão") de que a tentativa fica registrada.
 *
 * Append-only, e por isso sem `updated_at`, no mesmo molde de `redistribuicao`. `papel` fica
 * copiado aqui, e não só resolvido por `usuarioId`, porque `EditarPermissoes` muda o papel
 * depois — o registro tem que continuar dizendo qual papel foi recusado naquele instante.
 *
 * `enableRLS()` sem policy pelo mesmo motivo das outras: fecha a tabela para a Data API do
 * Supabase.
 */
export const acessoNegado = pgTable(
	'acesso_negado',
	{
		id: uuid('id').primaryKey(),
		usuarioId: uuid('usuario_id')
			.notNull()
			.references(() => usuario.id),
		papel: varchar('papel', { length: 24 }).notNull(),
		usecase: varchar('usecase', { length: 120 }).notNull(),
		negadoEm: timestamp('negado_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('acesso_negado_usuario_idx').on(table.usuarioId)],
).enableRLS()
