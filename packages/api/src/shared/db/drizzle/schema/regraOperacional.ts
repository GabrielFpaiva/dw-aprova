import { sql } from 'drizzle-orm'
import { check, integer, pgTable, smallint, timestamp } from 'drizzle-orm/pg-core'

/**
 * Os prazos da tela `G05 · Regras operacionais`, que o administrador geral edita. Uma linha só
 * (`id = 1`): a regra vale para a imobiliária inteira.
 *
 * Sem linha, quem lê aplica os padrões do pen — processo parado 10 dias, cliente sem contato 7.
 * Só as regras que alguém lê hoje (as rotinas periódicas); as outras da `G05` entram quando alguém
 * as ler. Spec `2026-09-22-rotinas-periodicas-design.md`.
 */
export const regraOperacional = pgTable(
	'regra_operacional',
	{
		id: smallint('id').primaryKey().default(1),
		processoParadoDias: integer('processo_parado_dias').notNull().default(10),
		clienteSemContatoDias: integer('cliente_sem_contato_dias').notNull().default(7),
		atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
	},
	t => [
		check('regra_operacional_linha_unica', sql`${t.id} = 1`),
		check(
			'regra_operacional_prazos_positivos',
			sql`${t.processoParadoDias} > 0 and ${t.clienteSemContatoDias} > 0`,
		),
	],
).enableRLS()
