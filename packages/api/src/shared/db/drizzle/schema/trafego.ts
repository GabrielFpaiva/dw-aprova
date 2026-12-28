import { sql } from 'drizzle-orm'
import {
	boolean,
	check,
	date,
	index,
	integer,
	pgTable,
	primaryKey,
	smallint,
	text,
	timestamp,
	varchar,
} from 'drizzle-orm/pg-core'

/**
 * O que a conta de anúncios da Meta informa (task 130.6). O Hub só lê a Meta, e a tela só lê daqui: com a Meta fora do
 * ar, fica o último número e a hora dele. Os ids são os da Meta. Nenhum dado de pessoa.
 *
 * O lead não aponta para cá: a ligação é calculada na leitura (`trafego/objects/sinalDeAnuncio.ts`).
 */
export const campanhaDeAnuncio = pgTable('campanha_de_anuncio', {
	id: varchar('id', { length: 32 }).primaryKey(),
	nome: text('nome').notNull(),
	/** A que a Meta deixou de informar fica, fora do ar: o gasto antigo é dela. */
	noAr: boolean('no_ar').notNull(),
	/** A miniatura do anúncio. O endereço da Meta vence; cada leitura traz outro. */
	imagem: text('imagem'),
}).enableRLS()

export const anuncioDaMeta = pgTable('anuncio_da_meta', {
	id: varchar('id', { length: 32 }).primaryKey(),
	campanhaId: varchar('campanha_id', { length: 32 })
		.notNull()
		.references(() => campanhaDeAnuncio.id),
}).enableRLS()

export const gastoDiario = pgTable(
	'gasto_diario',
	{
		campanhaId: varchar('campanha_id', { length: 32 })
			.notNull()
			.references(() => campanhaDeAnuncio.id),
		/** O dia no fuso da conta de anúncios. */
		dia: date('dia', { mode: 'string' }).notNull(),
		centavos: integer('centavos').notNull(),
	},
	t => [
		primaryKey({ columns: [t.campanhaId, t.dia] }),
		index('gasto_diario_dia_idx').on(t.dia),
		check('gasto_diario_nao_negativo', sql`${t.centavos} >= 0`),
	],
).enableRLS()

/** Uma linha só: a hora da última leitura completa. Sem linha, a Meta nunca foi lida. */
export const leituraDaMeta = pgTable(
	'leitura_da_meta',
	{
		id: smallint('id').primaryKey().default(1),
		em: timestamp('em', { withTimezone: true }).notNull(),
	},
	t => [check('leitura_da_meta_linha_unica', sql`${t.id} = 1`)],
).enableRLS()
