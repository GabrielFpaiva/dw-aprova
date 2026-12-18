import { sql } from 'drizzle-orm'
import {
	boolean,
	check,
	index,
	integer,
	pgTable,
	smallint,
	timestamp,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core'
import { envioDeLead } from './envioDeLead'
import { lead } from './lead'
import { usuario } from './usuario'

/**
 * A esteira automática dos leads (pedido da Jhulyenne, desenho aprovado pelo Gabriel em 08/12/2026): a chave e os
 * números. Uma linha só (`id = 1`), como a `regra_operacional`; sem linha, vale `REGRAS_DA_ESTEIRA_PADRAO`, que é
 * desligada.
 *
 * **Nasce desligada** (`ligada = false`): liga com o ok do Gabriel, depois de avisar os corretores. Os números são a
 * proposta inicial da task (5 minutos por corretor, até 3 corretores, das 8 h às 20 h, cobrança com 1 h e aviso à
 * gerente com 3 h) e ficam aqui para mudar sem deploy, depois de confirmados com a Jhulyenne. Os padrões das colunas
 * repetem `REGRAS_DA_ESTEIRA_PADRAO` (`lead/objects/RegrasDaEsteira.ts`).
 *
 * `ligada_em` é a régua de "só os leads novos": entra na esteira o lead que nasceu depois de a esteira ser ligada
 * pela última vez. O lead que já estava na fila não sai sozinho.
 *
 * As horas são do relógio de João Pessoa (UTC-3, sem horário de verão), `abre_as` inclusive e `fecha_as` exclusive.
 */
export const esteiraDeLeads = pgTable(
	'esteira_de_leads',
	{
		id: smallint('id').primaryKey().default(1),
		ligada: boolean('ligada').notNull().default(false),
		ligadaEm: timestamp('ligada_em', { withTimezone: true }),
		prazoDoAceiteMinutos: integer('prazo_do_aceite_minutos').notNull().default(5),
		tentativas: integer('tentativas').notNull().default(3),
		abreAs: integer('abre_as').notNull().default(8),
		fechaAs: integer('fecha_as').notNull().default(20),
		cobrancaMinutos: integer('cobranca_minutos').notNull().default(60),
		avisoAGerenteMinutos: integer('aviso_a_gerente_minutos').notNull().default(180),
		atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadaPor: uuid('atualizada_por').references(() => usuario.id),
	},
	t => [
		check('esteira_de_leads_linha_unica', sql`${t.id} = 1`),
		check('esteira_de_leads_ligada_tem_data', sql`not ${t.ligada} or ${t.ligadaEm} is not null`),
		check(
			'esteira_de_leads_numeros',
			sql`${t.prazoDoAceiteMinutos} between 1 and 120 and ${t.tentativas} between 1 and 20 and ${t.cobrancaMinutos} between 1 and 1440 and ${t.avisoAGerenteMinutos} > ${t.cobrancaMinutos} and ${t.avisoAGerenteMinutos} <= 2880`,
		),
		check(
			'esteira_de_leads_horario',
			sql`${t.abreAs} between 0 and 23 and ${t.fechaAs} between 1 and 24 and ${t.abreAs} < ${t.fechaAs}`,
		),
	],
).enableRLS()

/**
 * A passagem de um lead pela esteira: uma linha por lead, da entrada (a rotina o pega na fila) ao fim — aceito,
 * devolvido à gerente, enviado por ela à mão, ou fora da fila. Os envios da esteira são os `envio_de_lead` do lead
 * com `enviado_por` nulo; quem conta as tentativas são eles.
 *
 * Depois do aceite a linha segue a cobrança do primeiro contato: `cobrado_em` (o corretor foi cobrado),
 * `gerente_avisada_em` (a gerente foi avisada) e `cobranca_encerrada_em` (o contato chegou, ou o lead mudou de mãos).
 * Cada aviso uma vez: quem grava a data é quem avisa, com a linha travada.
 */
export const esteiraDoLead = pgTable(
	'esteira_do_lead',
	{
		leadId: uuid('lead_id')
			.primaryKey()
			.references(() => lead.id, { onDelete: 'cascade' }),
		entrouEm: timestamp('entrou_em', { withTimezone: true }).notNull(),
		/** `ACEITO`, `DEVOLVIDO`, `MANUAL` ou `FORA_DA_FILA`; nulo enquanto a esteira cuida do lead. */
		desfecho: varchar('desfecho', { length: 16 }),
		encerradaEm: timestamp('encerrada_em', { withTimezone: true }),
		/** O envio aceito, de onde a cobrança conta. */
		envioAceitoId: uuid('envio_aceito_id').references(() => envioDeLead.id, { onDelete: 'set null' }),
		cobradoEm: timestamp('cobrado_em', { withTimezone: true }),
		gerenteAvisadaEm: timestamp('gerente_avisada_em', { withTimezone: true }),
		/** A cobrança acabou: o primeiro contato chegou, ou o lead mudou de mãos (a gerente passou a outro). */
		cobrancaEncerradaEm: timestamp('cobranca_encerrada_em', { withTimezone: true }),
	},
	t => [
		index('esteira_do_lead_aberta_idx').on(t.entrouEm).where(sql`${t.desfecho} is null`),
		index('esteira_do_lead_cobranca_idx')
			.on(t.encerradaEm)
			.where(
				sql`${t.desfecho} = 'ACEITO' and ${t.cobrancaEncerradaEm} is null and ${t.gerenteAvisadaEm} is null`,
			),
		check(
			'esteira_do_lead_desfecho_valido',
			sql`${t.desfecho} is null or ${t.desfecho} in ('ACEITO', 'DEVOLVIDO', 'MANUAL', 'FORA_DA_FILA')`,
		),
		check('esteira_do_lead_desfecho_tem_data', sql`(${t.desfecho} is null) = (${t.encerradaEm} is null)`),
	],
).enableRLS()
