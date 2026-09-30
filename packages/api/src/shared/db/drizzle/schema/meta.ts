import { sql } from 'drizzle-orm'
import { char, check, integer, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * A meta de vendas do corretor no mês (decisão 12 da supertask de 29/09, task 73): quantas
 * negociações com contrato assinado o Gerente espera daquele corretor naquele mês civil de
 * Fortaleza. Uma linha por corretor e mês; tirar a meta apaga a linha.
 *
 * O mês é texto `AAAA-MM` (o mesmo da rota e da tela), e não uma data: "o dia 1º" em `date` não diz
 * de que fuso, e o corte do mês é o de Fortaleza, feito na leitura (`Mes.intervalo`).
 *
 * Os `CHECK`s repetem a regra da entidade (`MetaDeVenda`) para quem gravar por fora dela.
 */
export const metaDeVenda = pgTable(
	'meta_de_venda',
	{
		id: uuid('id').primaryKey(),
		corretorId: uuid('corretor_id')
			.notNull()
			.references(() => usuario.id),
		mes: char('mes', { length: 7 }).notNull(),
		quantidade: integer('quantidade').notNull(),
		definidaPor: uuid('definida_por')
			.notNull()
			.references(() => usuario.id),
		definidaEm: timestamp('definida_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('meta_de_venda_corretor_mes_unq').on(table.corretorId, table.mes),
		check('meta_de_venda_mes', sql`${table.mes} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
		check('meta_de_venda_quantidade', sql`${table.quantidade} between 1 and 999`),
	],
).enableRLS()
