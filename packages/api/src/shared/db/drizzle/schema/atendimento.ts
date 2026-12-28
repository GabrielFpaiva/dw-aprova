import { sql } from 'drizzle-orm'
import {
	bigint,
	boolean,
	check,
	index,
	integer,
	pgTable,
	smallint,
	text,
	timestamp,
	unique,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core'
import { lead } from './lead'
import { usuario } from './usuario'

/**
 * A conversa do atendimento automático (spec `2026-11-28-atendimento-instagram-design.md`): uma por pessoa por canal.
 * Renda, FGTS, carteira e restrição são dado pessoal financeiro: ficam aqui, no banco do DW, e só a API lê.
 *
 * `lead_id` sem `on delete`, como `envio_de_lead`: apagar o lead sem repassar a conversa (a fusão passa) falha
 * alto, em vez de deixar uma conversa `ENTREGUE` sem lead.
 */
export const conversa = pgTable(
	'conversa',
	{
		id: uuid('id').primaryKey(),
		canal: varchar('canal', { length: 16 }).notNull(),
		contato: varchar('contato', { length: 64 }).notNull(),
		estado: varchar('estado', { length: 16 }).notNull(),
		rendaCentavos: integer('renda_centavos'),
		fgts: boolean('fgts'),
		carteiraAssinada: boolean('carteira_assinada'),
		restricaoNoNome: boolean('restricao_no_nome'),
		nome: varchar('nome', { length: 120 }),
		telefone: varchar('telefone', { length: 11 }),
		interesse: varchar('interesse', { length: 1000 }),
		tentativasSemResposta: integer('tentativas_sem_resposta').notNull().default(0),
		comPessoaDesde: timestamp('com_pessoa_desde', { withTimezone: true }),
		anuncioId: varchar('anuncio_id', { length: 64 }),
		anuncioTitulo: varchar('anuncio_titulo', { length: 255 }),
		leadId: uuid('lead_id').references(() => lead.id),
		// quem espera a equipe (task 130.5): sai com a resposta dela, com o "Já resolvi" ou com a volta do bot. O motivo é a
		// frase da IA, que pode ter dado da pessoa: não vai à auditoria nem à notificação
		chamadoEm: timestamp('chamado_em', { withTimezone: true }),
		chamadoMotivo: varchar('chamado_motivo', { length: 160 }),
		perfilNome: varchar('perfil_nome', { length: 120 }),
		perfilUsername: varchar('perfil_username', { length: 64 }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		// arbitra duas mensagens da mesma pessoa ao mesmo tempo (`abrirSeAusente`)
		unique('conversa_canal_contato_unq').on(table.canal, table.contato),
		index('conversa_lead_id_idx').on(table.leadId),
		check('conversa_canal_valido', sql`${table.canal} in ('INSTAGRAM', 'WHATSAPP', 'SITE', 'APP')`),
		check(
			'conversa_estado_valido',
			sql`${table.estado} in ('QUALIFICANDO', 'ENTREGUE', 'BARRADA', 'COM_PESSOA', 'ENCERRADA')`,
		),
	],
).enableRLS()

/**
 * `ordem` desempata o que a hora não separa: o bot manda até três mensagens no mesmo milissegundo, e a IA as lê na
 * ordem em que foram gravadas. `em` é a hora da mensagem (a da Meta), não a do banco.
 */
export const mensagem = pgTable(
	'mensagem',
	{
		id: uuid('id').primaryKey(),
		ordem: bigint('ordem', { mode: 'number' }).notNull().generatedAlwaysAsIdentity(),
		conversaId: uuid('conversa_id')
			.notNull()
			.references(() => conversa.id, { onDelete: 'cascade' }),
		autor: varchar('autor', { length: 16 }).notNull(),
		texto: text('texto').notNull(),
		// o `mid` da Meta (base64 longo, sem tamanho documentado): a reentrega do webhook grava uma vez só
		idExterno: text('id_externo').unique('mensagem_id_externo_unq'),
		// só na mensagem do bot: o `mid` do eco que casou com ela, que pode não ser o `message_id` do envio (D-25)
		ecoMid: text('eco_mid'),
		em: timestamp('em', { withTimezone: true }).notNull(),
	},
	table => [
		index('mensagem_conversa_ordem_idx').on(table.conversaId, table.ordem),
		check('mensagem_autor_valido', sql`${table.autor} in ('PESSOA', 'BOT', 'EQUIPE')`),
	],
).enableRLS()

/**
 * A chave da Duda no Direct, que a gerente liga e desliga (task 130.5). Uma linha só, como a `regra_operacional`; **sem
 * linha, ligada**: a Duda já estava no ar quando a chave nasceu. A variável `ATENDIMENTO_LIGADO` segue como trava geral, e
 * o chat do site e do app não olha para cá.
 */
export const chaveDaDuda = pgTable(
	'chave_da_duda',
	{
		id: smallint('id').primaryKey().default(1),
		ligada: boolean('ligada').notNull(),
		atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadaPor: uuid('atualizada_por').references(() => usuario.id),
	},
	t => [check('chave_da_duda_linha_unica', sql`${t.id} = 1`)],
).enableRLS()
