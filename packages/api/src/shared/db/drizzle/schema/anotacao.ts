import { sql } from 'drizzle-orm'
import { check, index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { negociacao } from './negociacao'
import { usuario } from './usuario'

/**
 * As "etapas personalizadas" da linha do tempo da negociação (decisão 9 da supertask de 29/09,
 * task 67): anotações de texto curto que corretor e correspondente escrevem ao lado das etapas
 * oficiais, sem mudar nenhuma. Só se insere: não há edição nem exclusão.
 *
 * Os `CHECK`s repetem a regra da entidade (`Anotacao`) para quem gravar por fora dela: o texto já
 * aparado, de 2 a 140 caracteres, e o papel de quem anota. `autor_papel` é uma cópia do papel no
 * momento, porque o papel da pessoa muda.
 *
 * O índice serve a leitura: as anotações de uma negociação, pela ordem em que foram escritas.
 */
export const anotacaoDaNegociacao = pgTable(
	'anotacao_da_negociacao',
	{
		id: uuid('id').primaryKey(),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		texto: varchar('texto', { length: 140 }).notNull(),
		autorId: uuid('autor_id')
			.notNull()
			.references(() => usuario.id),
		autorPapel: varchar('autor_papel', { length: 24 }).notNull(),
		em: timestamp('em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('anotacao_da_negociacao_negociacao_idx').on(table.negociacaoId, table.em),
		check(
			'anotacao_da_negociacao_texto',
			sql`char_length(${table.texto}) between 2 and 140 and ${table.texto} = btrim(${table.texto})`,
		),
		check('anotacao_da_negociacao_papel', sql`${table.autorPapel} in ('CORRETOR', 'CORRESPONDENTE')`),
	],
).enableRLS()
