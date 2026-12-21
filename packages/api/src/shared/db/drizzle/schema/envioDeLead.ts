import { sql } from 'drizzle-orm'
import { bigint, check, index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'
import { lead } from './lead'
import { usuario } from './usuario'

/**
 * O envio de um lead a um corretor, com aceite em 5 minutos (task 63, decisão 6 da supertask de 29/09).
 * Uma linha por envio: o Gerente manda, o corretor aceita ou recusa, ou o prazo passa.
 *
 * A situação é calculada na leitura, sem rotina: sem resposta e antes de `expira_em` o envio está
 * aguardando; depois, expirado, e o lead volta a ser do Gerente, que pode mandar ao mesmo ou a outro.
 * "Um envio vivo por lead" depende do relógio, então não cabe num índice único: quem envia trava a linha
 * do lead e confere o último envio (`EnviarLead`).
 *
 * `expira_em` é gravado (e não deduzido de `enviada_em`): o prazo de quando o envio saiu vale para ele,
 * mesmo que um dia o prazo mude. Aceite e recusa se excluem (`CHECK`).
 *
 * `ordem` é a ordem de nascimento das linhas, do banco (review do Codex na #189): "o último envio do lead" é
 * por ela, e não por `enviada_em` com o uuid de desempate — dois envios no mesmo milissegundo ficavam na ordem
 * de um id aleatório, e o recusado mais velho podia passar por último, com um vivo depois dele.
 *
 * O índice dos sem resposta leva o prazo (review do Codex na #189): o expirado nunca ganha resposta e fica
 * nele para sempre; a B02 procura os do corretor com `expira_em > agora`, e o prazo no índice corta o
 * histórico.
 */
export const envioDeLead = pgTable(
	'envio_de_lead',
	{
		id: uuid('id').primaryKey(),
		ordem: bigint('ordem', { mode: 'number' }).notNull().generatedAlwaysAsIdentity(),
		leadId: uuid('lead_id')
			.notNull()
			.references(() => lead.id),
		corretorId: uuid('corretor_id')
			.notNull()
			.references(() => usuario.id),
		/** Quem enviou; nulo no envio da distribuição automática (08/12/2026), que não tem pessoa por trás. */
		enviadoPor: uuid('enviado_por').references(() => usuario.id),
		enviadaEm: timestamp('enviada_em', { withTimezone: true }).notNull(),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		aceitaEm: timestamp('aceita_em', { withTimezone: true }),
		recusadaEm: timestamp('recusada_em', { withTimezone: true }),
	},
	table => [
		index('envio_de_lead_lead_ordem_idx').on(table.leadId, table.ordem),
		index('envio_de_lead_corretor_prazo_sem_resposta_idx')
			.on(table.corretorId, table.expiraEm)
			.where(sql`${table.aceitaEm} is null and ${table.recusadaEm} is null`),
		check('envio_de_lead_uma_resposta', sql`${table.aceitaEm} is null or ${table.recusadaEm} is null`),
		check('envio_de_lead_prazo', sql`${table.expiraEm} > ${table.enviadaEm}`),
	],
).enableRLS()
