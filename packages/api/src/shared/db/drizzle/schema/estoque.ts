import {
	boolean,
	index,
	integer,
	jsonb,
	numeric,
	pgEnum,
	pgTable,
	text,
	timestamp,
	unique,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core'

export const estadoUnidade = pgEnum('estado_unidade', [
	'DISPONIVEL',
	'EM_NEGOCIACAO',
	'RESERVADA',
	'VENDIDA',
	'BLOQUEADA',
])

/**
 * A preferência de andar do cliente (task 93, reunião de 08/10): no lugar de escolher a unidade, ele diz
 * se prefere o térreo, um andar intermediário ou o último andar. A unidade nunca entra no sistema.
 */
export const preferenciaAndar = pgEnum('preferencia_andar', ['TERREO', 'INTERMEDIARIO', 'ULTIMO'])

export const empreendimento = pgTable('empreendimento', {
	id: uuid('id').primaryKey(),
	nome: varchar('nome', { length: 160 }).notNull(),
	endereco: jsonb('endereco')
		.$type<{ logradouro: string; numero: string; bairro: string; cidade: string; uf: string; cep: string }>()
		.notNull(),
	descricao: text('descricao').notNull(),
	caracteristicas: text('caracteristicas').array().notNull(),
	galeria: jsonb('galeria').$type<string[]>().notNull(),
	publicado: boolean('publicado').notNull().default(false),
	/**
	 * O valor do prédio (task 93): é dele que saem a simulação, o VGV e a comissão, já que ninguém
	 * cadastra unidade. Anulável: o empreendimento de antes não tem, e sem ele a venda não assina.
	 */
	valor: numeric('valor', { precision: 12, scale: 2 }),
	/** O que o atendimento do Instagram informa (spec da Duda, D-17): a parcela, nunca o `valor`. */
	parcelaAPartirDe: numeric('parcela_a_partir_de', { precision: 10, scale: 2 }),
	quartos: varchar('quartos', { length: 40 }),
	metragem: varchar('metragem', { length: 40 }),
	entrega: varchar('entrega', { length: 60 }),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

export const unidade = pgTable(
	'unidade',
	{
		id: uuid('id').primaryKey(),
		empreendimentoId: uuid('empreendimento_id')
			.notNull()
			.references(() => empreendimento.id),
		bloco: varchar('bloco', { length: 32 }).notNull(),
		numero: varchar('numero', { length: 32 }).notNull(),
		andar: integer('andar').notNull(),
		planta: varchar('planta', { length: 120 }).notNull(),
		quartos: integer('quartos').notNull(),
		metragem: numeric('metragem', { precision: 8, scale: 2 }).notNull(),
		valor: numeric('valor', { precision: 12, scale: 2 }).notNull(),
		estado: estadoUnidade('estado').notNull().default('DISPONIVEL'),
		motivoBloqueio: text('motivo_bloqueio'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		unique('unidade_empreendimento_bloco_numero_unique').on(
			table.empreendimentoId,
			table.bloco,
			table.numero,
		),
	],
).enableRLS()

export const unidadeHistorico = pgTable(
	'unidade_historico',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		unidadeId: uuid('unidade_id')
			.notNull()
			.references(() => unidade.id),
		de: estadoUnidade('de').notNull(),
		para: estadoUnidade('para').notNull(),
		motivo: text('motivo'),
		usuarioId: uuid('usuario_id').notNull(),
		criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('unidade_historico_unidade_id_idx').on(table.unidadeId)],
).enableRLS()
