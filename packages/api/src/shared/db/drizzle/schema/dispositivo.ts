import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'

export const plataformaDispositivo = pgEnum('plataforma_dispositivo', ['ANDROID', 'IOS', 'WEB'])

/**
 * O aparelho onde o cliente recebe push. Uma linha por instalação do app, não por pessoa:
 * quem tem celular e tablet tem duas.
 *
 * **`token` é único no sistema inteiro, e não por cliente.** O token do FCM identifica a
 * instalação, não a pessoa — se outro cliente entra no mesmo aparelho, o mesmo token passa a
 * ser dele, e o registro reaponta `cliente_id` em vez de inserir. Sem essa unicidade, o
 * aviso da visita de quem saiu chegaria a quem entrou, que é vazamento de dado pessoal por
 * um caminho que ninguém audita.
 *
 * **Não é append-only e não tem `removido_em`.** Sair da conta apaga a linha. Guardar token
 * revogado não serve a nada: ele não entrega mais nada, e manter o par cliente-aparelho
 * depois do logout é dado pessoal sem finalidade. O rastro de quem registrou e quando fica
 * na auditoria, que é append-only de verdade.
 *
 * `plataforma` existe para o adaptador saber o que fazer: no Android e no iOS o transporte é
 * push nativo, no WEB é a mesma credencial do FCM por outro caminho. Nenhuma regra de
 * negócio lê este campo.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase, como no resto.
 */
export const dispositivo = pgTable(
	'dispositivo',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		token: text('token').notNull(),
		plataforma: plataformaDispositivo('plataforma').notNull(),
		registradoEm: timestamp('registrado_em', { withTimezone: true }).notNull().defaultNow(),
		/** Atualizado a cada registro do mesmo token, para a varredura saber o que está morto. */
		vistoEm: timestamp('visto_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('dispositivo_token_unico').on(table.token),
		index('dispositivo_cliente_idx').on(table.clienteId),
	],
).enableRLS()
