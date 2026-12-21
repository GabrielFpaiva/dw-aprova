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
 * A distribuição automática dos leads (pedido da Jhulyenne; desenho de 08/12/2026, refeito pelo plano de 21/12): a trava
 * de lançamento e os números. Uma linha só (`id = 1`), como a `regra_operacional`; sem linha, vale
 * `REGRAS_DA_DISTRIBUICAO_PADRAO`, que é desligada.
 *
 * **`ligada` é trava de lançamento, não botão** (decisão do Cauet, 21/12): não há tela nem rota que a mude. A equipe
 * técnica liga uma vez, com o ok do Gabriel, por SQL (`update distribuicao_de_leads set ligada = true, ligada_em = now()`
 * ou o `insert` da linha). Não existe "pausar tudo".
 *
 * Os números são a proposta da task (5 minutos por corretor, até 3 corretores, das 8 h às 20 h, cobrança com 1 h e aviso
 * à gerente com 3 h) e as decisões de 21/12 (sai da distribuição quem perde 2 envios seguidos; sem ninguém disponível, o
 * lead vai à gerente em 10 minutos). Ficam aqui para mudar sem deploy; a gerente os vê, quem muda é a equipe técnica.
 * Os padrões das colunas repetem `REGRAS_DA_DISTRIBUICAO_PADRAO` (`lead/objects/RegrasDaDistribuicao.ts`).
 *
 * `ligada_em` é a régua de "só os leads novos": entra na distribuição o lead que nasceu depois de ela ser ligada. O
 * lead que já estava na fila não sai sozinho.
 *
 * As horas são do relógio de João Pessoa (UTC-3, sem horário de verão), `abre_as` inclusive e `fecha_as` exclusive.
 */
export const distribuicaoDeLeads = pgTable(
	'distribuicao_de_leads',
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
		/** Quantos envios seguidos sem resposta tiram o corretor da distribuição até a próxima abertura. */
		perdidosParaPausar: integer('perdidos_para_pausar').notNull().default(2),
		/** Quanto tempo do horário o lead sem ninguém disponível espera antes de ir à gerente. */
		semNinguemMinutos: integer('sem_ninguem_minutos').notNull().default(10),
		atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadaPor: uuid('atualizada_por').references(() => usuario.id),
	},
	t => [
		check('distribuicao_de_leads_linha_unica', sql`${t.id} = 1`),
		check('distribuicao_de_leads_ligada_tem_data', sql`not ${t.ligada} or ${t.ligadaEm} is not null`),
		check(
			'distribuicao_de_leads_numeros',
			sql`${t.prazoDoAceiteMinutos} between 1 and 120 and ${t.tentativas} between 1 and 20 and ${t.cobrancaMinutos} between 1 and 1440 and ${t.avisoAGerenteMinutos} > ${t.cobrancaMinutos} and ${t.avisoAGerenteMinutos} <= 2880 and ${t.perdidosParaPausar} between 1 and 20 and ${t.semNinguemMinutos} between 1 and 240`,
		),
		check(
			'distribuicao_de_leads_horario',
			sql`${t.abreAs} between 0 and 23 and ${t.fechaAs} between 1 and 24 and ${t.abreAs} < ${t.fechaAs}`,
		),
	],
).enableRLS()

/**
 * A passagem de um lead pela distribuição: uma linha por lead, da entrada (a rotina o pega na fila) ao fim — aceito,
 * devolvido à gerente, enviado por ela à mão, ou fora da fila. Os envios da distribuição são os `envio_de_lead` do lead
 * com `enviado_por` nulo; quem conta as tentativas são eles.
 *
 * Depois do aceite a linha segue a cobrança do primeiro contato: `cobrado_em` (o corretor foi cobrado),
 * `gerente_avisada_em` (a gerente foi avisada) e `cobranca_encerrada_em` (o contato chegou, ou o lead mudou de mãos).
 * Cada aviso uma vez: quem grava a data é quem avisa, com a linha travada.
 */
export const distribuicaoDoLead = pgTable(
	'distribuicao_do_lead',
	{
		leadId: uuid('lead_id')
			.primaryKey()
			.references(() => lead.id, { onDelete: 'cascade' }),
		entrouEm: timestamp('entrou_em', { withTimezone: true }).notNull(),
		/** `ACEITO`, `DEVOLVIDO`, `MANUAL` ou `FORA_DA_FILA`; nulo enquanto a distribuição cuida do lead. */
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
		index('distribuicao_do_lead_aberta_idx').on(t.entrouEm).where(sql`${t.desfecho} is null`),
		index('distribuicao_do_lead_cobranca_idx')
			.on(t.encerradaEm)
			.where(
				sql`${t.desfecho} = 'ACEITO' and ${t.cobrancaEncerradaEm} is null and ${t.gerenteAvisadaEm} is null`,
			),
		check(
			'distribuicao_do_lead_desfecho_valido',
			sql`${t.desfecho} is null or ${t.desfecho} in ('ACEITO', 'DEVOLVIDO', 'MANUAL', 'FORA_DA_FILA')`,
		),
		check(
			'distribuicao_do_lead_desfecho_tem_data',
			sql`(${t.desfecho} is null) = (${t.encerradaEm} is null)`,
		),
	],
).enableRLS()
