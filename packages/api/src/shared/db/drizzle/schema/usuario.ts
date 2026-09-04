import { boolean, index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

/**
 * Quem opera o Hub, do lado do negócio.
 *
 * A identidade em si mora em `auth.users`, do Supabase: e-mail, senha, segundo fator e
 * sessão são responsabilidade dele. Esta tabela guarda o que é nosso — papel, código do
 * corretor e se o acesso segue valendo — usando o mesmo `id` como chave.
 *
 * Nome e e-mail ficam repetidos aqui de propósito: a tela da equipe lista pessoas o tempo
 * todo, e cruzar com outro schema em toda consulta não paga o custo.
 *
 * `enableRLS()` sem nenhuma policy é o que fecha a tabela para a Data API do Supabase, que
 * expõe o schema `public` para as roles `anon` e `authenticated` — e a chave `anon` vai no
 * front. Sem isso, dava para ler nomes e e-mails e escrever `papel` ou `ativo` por fora da
 * API, contornando a autorização do `Handler`. A API entra com a service role, que passa
 * por cima da RLS; ninguém mais entra.
 */
export const usuario = pgTable(
	'usuario',
	{
		id: uuid('id').primaryKey(),
		nome: varchar('nome', { length: 120 }).notNull(),
		email: varchar('email', { length: 160 }).notNull().unique(),
		papel: varchar('papel', { length: 24 }).notNull(),
		/** Código permanente do corretor, usado no link que atribui o lead direto a ele. */
		codigoCorretor: varchar('codigo_corretor', { length: 16 }).unique(),
		/**
		 * Desativar aqui tira o acesso na requisição seguinte, sem esperar o token expirar.
		 * É o que a tela A11 faz ao desativar alguém da equipe.
		 */
		ativo: boolean('ativo').notNull().default(true),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('usuario_papel_idx').on(table.papel)],
).enableRLS()
