import { sql } from 'drizzle-orm'
import {
	check,
	date,
	index,
	integer,
	pgEnum,
	pgTable,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { processoCaixa } from './financiamento'
import { negociacao } from './negociacao'

/** O domínio (`MotivoDoFollowUp` em `@followup/enums`) é espelho disto, na mesma ordem. */
export const motivoFollowUp = pgEnum('motivo_follow_up', [
	'CREDITO_RECUSADO',
	'CREDITO_CONDICIONADO',
	'DESISTENCIA_PELA_PARCELA',
])

/** Como o follow-up acabou (`EncerramentoDoFollowUp`). */
export const encerramentoFollowUp = pgEnum('encerramento_follow_up', ['SEM_INTERESSE', 'RETOMOU'])

export const estadoFollowUp = pgEnum('estado_follow_up', ['ATIVO', 'ENCERRADO'])

/**
 * O follow-up mensal (decisão 13 da supertask de 29/09, task 71): o cliente que não seguiu — crédito
 * recusado ou condicionado (task 65), desistência pelo valor da parcela no cancelamento — volta à mão
 * do corretor a cada 30 dias, até ele encerrar.
 *
 * **O corretor não é coluna.** É o de origem do lead (`lead.corretor_origem_id`), ativo; sem ele, o
 * responsável (`cliente.corretor_id`), ativo; sem nenhum, o Gerente (decisão 4). Calculado na leitura
 * (`DONO_DO_FOLLOW_UP`), para a redistribuição e a desativação não deixarem follow-up com quem saiu.
 *
 * `proximo_contato_em` é o dia civil de Fortaleza; `avisado_para`, o dia que a rotina já avisou — a
 * chave de "um aviso por data", na linha, travada. `criado_em` é o instante com que a leitura compara o
 * processo e a negociação que vieram depois ("retomado", `RETOMADO` em `@followup/repositories`).
 */
export const followUp = pgTable(
	'follow_up',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		/** O processo do crédito não aprovado; nulo na desistência pela parcela. */
		processoId: uuid('processo_id').references(() => processoCaixa.id),
		motivo: motivoFollowUp('motivo').notNull(),
		estado: estadoFollowUp('estado').notNull(),
		proximoContatoEm: date('proximo_contato_em').notNull(),
		contatos: integer('contatos').notNull().default(0),
		ultimoContatoEm: timestamp('ultimo_contato_em', { withTimezone: true }),
		avisadoPara: date('avisado_para'),
		encerramento: encerramentoFollowUp('encerramento'),
		criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
		encerradoEm: timestamp('encerrado_em', { withTimezone: true }),
	},
	t => [
		/** Um follow-up vivo por cliente: a segunda recusa não abre outro. */
		uniqueIndex('follow_up_ativo_do_cliente').on(t.clienteId).where(sql`${t.estado} = 'ATIVO'`),
		index('follow_up_proximo_idx').on(t.proximoContatoEm).where(sql`${t.estado} = 'ATIVO'`),
		check(
			'follow_up_encerramento_check',
			sql`(${t.estado} = 'ENCERRADO') = (${t.encerradoEm} is not null)
				and (${t.estado} = 'ENCERRADO') = (${t.encerramento} is not null)`,
		),
		check(
			'follow_up_processo_check',
			sql`(${t.motivo} in ('CREDITO_RECUSADO', 'CREDITO_CONDICIONADO')) = (${t.processoId} is not null)`,
		),
		check(
			'follow_up_contatos_check',
			sql`${t.contatos} >= 0 and (${t.contatos} = 0) = (${t.ultimoContatoEm} is null)`,
		),
	],
).enableRLS()
