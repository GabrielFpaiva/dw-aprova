import { sql } from 'drizzle-orm'
import {
	check,
	date,
	numeric,
	pgEnum,
	pgTable,
	timestamp,
	uniqueIndex,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core'
import { processoCaixa } from './financiamento'
import { negociacao } from './negociacao'

/** O domínio (`EtapaFinanceiro` em `@financeiro/enums`) é espelho disto, na mesma ordem. */
export const etapaFinanceiro = pgEnum('etapa_financeiro', [
	'AGUARDANDO_PREFEITURA',
	'PREFEITURA_PAGOU',
	'NOTA_EMITIDA',
	'PAGAMENTO_EFETUADO',
	'ENCERRADO',
])

export const formaDePagamento = pgEnum('forma_de_pagamento', ['PIX', 'TRANSFERENCIA', 'BOLETO', 'CHEQUE'])

/** As etapas em que o que `desde` registra já existe (a partir dela, na ordem do enum). */
const aPartirDe = (etapa: (typeof etapaFinanceiro.enumValues)[number]) => {
	const seguintes = etapaFinanceiro.enumValues.slice(etapaFinanceiro.enumValues.indexOf(etapa))
	return sql.raw(seguintes.map(e => `'${e}'`).join(', '))
}

/**
 * O pós-conformidade de uma negociação (decisão 10 da supertask de 29/09, task 68): um registro por
 * negociação, aberto quando o processo dela chega a `CONFORME`, e que anda
 * `AGUARDANDO_PREFEITURA → PREFEITURA_PAGOU → NOTA_EMITIDA → PAGAMENTO_EFETUADO → ENCERRADO`.
 *
 * Os `CHECK`s repetem a regra da entidade (`Financeiro.restore`) para quem gravar por fora dela: cada
 * etapa tem o que registrou, e nada do que ainda não aconteceu; valores positivos; número da nota
 * aparado. As datas de negócio são `date`, informadas por quem registra; quem registrou e quando fica
 * na auditoria (`evento_auditoria`, entidade `financeiro`).
 */
export const financeiro = pgTable(
	'financeiro',
	{
		id: uuid('id').primaryKey(),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		processoId: uuid('processo_id')
			.notNull()
			.references(() => processoCaixa.id),
		etapa: etapaFinanceiro('etapa').notNull(),
		prefeituraPagouEm: date('prefeitura_pagou_em'),
		notaNumero: varchar('nota_numero', { length: 60 }),
		notaEmitidaEm: date('nota_emitida_em'),
		notaValor: numeric('nota_valor', { precision: 12, scale: 2 }),
		pagamentoEm: date('pagamento_em'),
		pagamentoValor: numeric('pagamento_valor', { precision: 12, scale: 2 }),
		pagamentoForma: formaDePagamento('pagamento_forma'),
		criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
		encerradoEm: timestamp('encerrado_em', { withTimezone: true }),
	},
	t => [
		uniqueIndex('financeiro_negociacao_unico').on(t.negociacaoId),
		check(
			'financeiro_prefeitura_check',
			sql`(${t.etapa} in (${aPartirDe('PREFEITURA_PAGOU')})) = (${t.prefeituraPagouEm} is not null)`,
		),
		check(
			'financeiro_nota_check',
			sql`(${t.etapa} in (${aPartirDe('NOTA_EMITIDA')})) = (${t.notaNumero} is not null)
				and (${t.notaNumero} is null) = (${t.notaEmitidaEm} is null)
				and (${t.notaNumero} is null) = (${t.notaValor} is null)
				and (${t.notaNumero} is null or (${t.notaNumero} = btrim(${t.notaNumero}) and ${t.notaNumero} <> ''))
				and (${t.notaValor} is null or ${t.notaValor} > 0)`,
		),
		check(
			'financeiro_pagamento_check',
			sql`(${t.etapa} in (${aPartirDe('PAGAMENTO_EFETUADO')})) = (${t.pagamentoEm} is not null)
				and (${t.pagamentoEm} is null) = (${t.pagamentoValor} is null)
				and (${t.pagamentoEm} is null) = (${t.pagamentoForma} is null)
				and (${t.pagamentoValor} is null or ${t.pagamentoValor} > 0)`,
		),
		check('financeiro_encerramento_check', sql`(${t.etapa} = 'ENCERRADO') = (${t.encerradoEm} is not null)`),
	],
).enableRLS()
