import { index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

/**
 * O rastro de cada vez que o `Handler` recusou um papel — o que sustenta o aviso da tela 05
 * ("Sem permissão") de que a tentativa fica registrada.
 *
 * Append-only, no mesmo molde de `redistribuicao`. `papel` fica copiado aqui, e não só
 * resolvido por `usuarioId`, porque `EditarPermissoes` muda o papel depois — o registro tem
 * que continuar dizendo qual papel foi recusado naquele instante.
 *
 * **Sem FK em `usuarioId`**, pelo mesmo motivo de `evento_auditoria`
 * (`shared/db/drizzle/schema/auditoria.ts`): uma linha de auditoria não pode impedir a
 * remoção da conta que ela audita. Com FK, apagar alguém da equipe depois de uma tentativa
 * negada travaria em `usuario_id_auth_users_fk` — justamente a pessoa mais provável de ser
 * removida por causa da própria tentativa.
 *
 * `enableRLS()` sem policy pelo mesmo motivo das outras: fecha a tabela para a Data API do
 * Supabase.
 */
export const acessoNegado = pgTable(
	'acesso_negado',
	{
		id: uuid('id').primaryKey(),
		usuarioId: uuid('usuario_id').notNull(),
		papel: varchar('papel', { length: 24 }).notNull(),
		usecase: varchar('usecase', { length: 120 }).notNull(),
		negadoEm: timestamp('negado_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('acesso_negado_usuario_idx').on(table.usuarioId)],
).enableRLS()
