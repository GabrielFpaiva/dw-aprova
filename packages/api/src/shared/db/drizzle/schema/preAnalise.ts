import { integer, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { usuario } from './usuario'

/**
 * A pré-análise do correspondente (task 106.5, E-2): o cliente que mandou pelo app os documentos do onboarding, ainda
 * sem negociação, com um correspondente que pode analisar esses documentos enquanto ela está aberta. Uma linha por
 * cliente (`pre_analise_cliente_unico`): reabrir é a mesma linha, e `reaberturas` conta as vezes.
 *
 * `correspondente_id` nulo com `encerrada_em` nulo é a órfã (E-3b): ninguém disponível quando ela abriu, ou o
 * correspondente saiu (E-11). Encerrada guarda o último correspondente, para reabrir com o mesmo (E-4).
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase, como as outras: o acesso é pela API.
 */
export const preAnalise = pgTable(
	'pre_analise',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		correspondenteId: uuid('correspondente_id').references(() => usuario.id),
		abertaEm: timestamp('aberta_em', { withTimezone: true }).notNull().defaultNow(),
		encerradaEm: timestamp('encerrada_em', { withTimezone: true }),
		reaberturas: integer('reaberturas').notNull().default(0),
	},
	table => [uniqueIndex('pre_analise_cliente_unico').on(table.clienteId)],
).enableRLS()
