import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { plataformaDispositivo } from './dispositivo'
import { usuario } from './usuario'

/**
 * O aparelho onde alguém da equipe (corretor, gerente, correspondente, financeiro) recebe push do Hub.
 * Tabela à parte de `dispositivo`, e não uma coluna `usuario_id` nula ao lado de `cliente_id`: lá o
 * `cliente_id` é `NOT NULL` e o par "exatamente um dos dois" pediria um CHECK a mais numa tabela que o
 * app do cliente já usa. Aqui a migration só adiciona.
 *
 * **`token` é único no sistema inteiro, e não por usuário**, pelo mesmo motivo de `dispositivo`: o token
 * identifica a instalação, e quem entra no aparelho de outro passa a ser o dono dele — o registro reaponta
 * `usuario_id` em vez de inserir. Sem isso o aviso de quem saiu chegaria a quem entrou.
 *
 * **Não é append-only e não tem `removido_em`**: sair da conta apaga a linha, e o rastro fica na
 * auditoria. O token nunca entra no dado auditado, é credencial de entrega.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase, como no resto.
 */
export const dispositivoDaEquipe = pgTable(
	'dispositivo_da_equipe',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		usuarioId: uuid('usuario_id')
			.notNull()
			.references(() => usuario.id),
		token: text('token').notNull(),
		plataforma: plataformaDispositivo('plataforma').notNull(),
		registradoEm: timestamp('registrado_em', { withTimezone: true }).notNull().defaultNow(),
		/** Atualizado a cada registro do mesmo token; a poda descarta o de `visto_em` mais antigo. */
		vistoEm: timestamp('visto_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('dispositivo_da_equipe_token_unico').on(table.token),
		index('dispositivo_da_equipe_usuario_idx').on(table.usuarioId),
	],
).enableRLS()
