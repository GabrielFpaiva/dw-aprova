import { index, integer, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'

export const canalDoCodigo = pgEnum('canal_do_codigo', ['EMAIL'])

/**
 * O desafio da identificação do app (task 29, frente 1): um código mandado a um contato antes de o token sair.
 *
 * `cpf_hash` e não o CPF: o desafio vive antes de o cliente existir, e a contagem de envios por hora só precisa
 * saber "o mesmo CPF". `codigo_hash` porque o código é credencial por 10 minutos. `cliente_id` nulo é o CPF
 * desconhecido, que só vira cliente na verificação; `destino` nulo é o desconhecido que ainda não informou o e-mail.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase, como no resto.
 */
export const desafioDeIdentificacao = pgTable(
	'desafio_de_identificacao',
	{
		id: uuid('id').primaryKey(),
		cpfHash: varchar('cpf_hash', { length: 64 }).notNull(),
		clienteId: uuid('cliente_id').references(() => cliente.id),
		canal: canalDoCodigo('canal').notNull(),
		destino: varchar('destino', { length: 160 }),
		codigoHash: varchar('codigo_hash', { length: 64 }),
		tentativas: integer('tentativas').notNull().default(0),
		envios: integer('envios').notNull().default(0),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		verificadoEm: timestamp('verificado_em', { withTimezone: true }),
		criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
		/** O último envio, para a contagem de envios por CPF por hora. */
		enviadoEm: timestamp('enviado_em', { withTimezone: true }),
		/** A versão dos termos aceita na 03 · Consentimento (task 29, frente 3). Nula nos desafios de antes. */
		termosVersao: varchar('termos_versao', { length: 16 }),
		termosAceitosEm: timestamp('termos_aceitos_em', { withTimezone: true }),
	},
	table => [index('desafio_cpf_enviado_idx').on(table.cpfHash, table.enviadoEm)],
).enableRLS()

/**
 * Cada envio de código, com a hora dele (review do Codex na #269): o limite de 3 por CPF por hora conta envio a
 * envio. Contar pelo `enviado_em` do desafio dava a hora do último reenvio a todos os anteriores.
 */
export const envioDoCodigo = pgTable(
	'envio_do_codigo',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		desafioId: uuid('desafio_id')
			.notNull()
			.references(() => desafioDeIdentificacao.id),
		cpfHash: varchar('cpf_hash', { length: 64 }).notNull(),
		enviadoEm: timestamp('enviado_em', { withTimezone: true }).notNull(),
	},
	table => [index('envio_do_codigo_cpf_idx').on(table.cpfHash, table.enviadoEm)],
).enableRLS()

/**
 * A sessão do app: o refresh token de 30 dias, em hash. Renovar cria a seguinte e marca esta como substituída;
 * usar de novo uma substituída é sinal de token roubado e revoga todas as do cliente (`SessaoDoApp`).
 */
export const sessaoDoApp = pgTable(
	'sessao_do_app',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		refreshHash: varchar('refresh_hash', { length: 64 }).notNull(),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		revogadaEm: timestamp('revogada_em', { withTimezone: true }),
		substituidaPor: uuid('substituida_por'),
		criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('sessao_refresh_hash_unico').on(table.refreshHash),
		index('sessao_cliente_idx').on(table.clienteId),
	],
).enableRLS()
