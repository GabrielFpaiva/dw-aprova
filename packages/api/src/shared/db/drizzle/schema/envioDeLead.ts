import { sql } from 'drizzle-orm'
import { check, index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'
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
 */
export const envioDeLead = pgTable(
	'envio_de_lead',
	{
		id: uuid('id').primaryKey(),
		leadId: uuid('lead_id')
			.notNull()
			.references(() => lead.id),
		corretorId: uuid('corretor_id')
			.notNull()
			.references(() => usuario.id),
		enviadoPor: uuid('enviado_por')
			.notNull()
			.references(() => usuario.id),
		enviadaEm: timestamp('enviada_em', { withTimezone: true }).notNull(),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		aceitaEm: timestamp('aceita_em', { withTimezone: true }),
		recusadaEm: timestamp('recusada_em', { withTimezone: true }),
	},
	table => [
		index('envio_de_lead_lead_idx').on(table.leadId, table.enviadaEm),
		index('envio_de_lead_corretor_sem_resposta_idx')
			.on(table.corretorId)
			.where(sql`${table.aceitaEm} is null and ${table.recusadaEm} is null`),
		check('envio_de_lead_uma_resposta', sql`${table.aceitaEm} is null or ${table.recusadaEm} is null`),
		check('envio_de_lead_prazo', sql`${table.expiraEm} > ${table.enviadaEm}`),
	],
).enableRLS()
