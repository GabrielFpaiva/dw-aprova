import { sql } from 'drizzle-orm'
import {
	check,
	index,
	integer,
	numeric,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core'
import { negociacao } from './negociacao'
import { usuario } from './usuario'
export const etapaProcesso = pgEnum('etapa_processo_caixa', [
	'DOCUMENTOS_RECEBIDOS',
	'SIMULACAO',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'PENDENCIA',
	'APROVADO',
	'CONTRATO_EMITIDO',
	'CONTRATO_ASSINADO',
	'RECUSADO',
])
export const tipoRetorno = pgEnum('tipo_retorno_caixa', [
	'EXIGENCIA',
	'APROVACAO',
	'RECUSA',
	'CONTRATO_EMITIDO',
])
export const ETAPAS_ENCERRADAS_PROCESSO = ['CONTRATO_ASSINADO', 'RECUSADO'] as const
const encerradas = sql.raw(ETAPAS_ENCERRADAS_PROCESSO.map(e => `'${e}'`).join(', '))
export const processoCaixa = pgTable(
	'processo_caixa',
	{
		id: uuid('id').primaryKey(),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		etapa: etapaProcesso('etapa').notNull(),
		protocolo: text('protocolo'),
		enviadoEm: timestamp('enviado_em', { withTimezone: true }),
		abertoPor: uuid('aberto_por')
			.notNull()
			.references(() => usuario.id),
		criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
		encerradoEm: timestamp('encerrado_em', { withTimezone: true }),
	},
	t => [
		uniqueIndex('processo_caixa_negociacao_vivo_unico')
			.on(t.negociacaoId)
			.where(sql`${t.etapa} not in (${encerradas})`),
		uniqueIndex('processo_caixa_protocolo_unico').on(t.protocolo).where(sql`${t.protocolo} is not null`),
		check(
			'processo_caixa_encerramento_check',
			sql`(${t.etapa} in (${encerradas})) = (${t.encerradoEm} is not null)`,
		),
		check(
			'processo_caixa_envio_check',
			sql`(${t.enviadoEm} is null or ${t.protocolo} is not null) and (${t.protocolo} is null or length(trim(${t.protocolo})) > 0)`,
		),
	],
).enableRLS()
const dinheiro = (nome: string) => numeric(nome, { precision: 12, scale: 2 }).notNull()
export const simulacao = pgTable(
	'simulacao',
	{
		id: uuid('id').primaryKey(),
		processoId: uuid('processo_id')
			.notNull()
			.references(() => processoCaixa.id),
		valorUnidade: dinheiro('valor_unidade'),
		rendaConsiderada: dinheiro('renda_considerada'),
		entrada: dinheiro('entrada'),
		subsidio: dinheiro('subsidio'),
		fgts: dinheiro('fgts'),
		valorFinanciado: dinheiro('valor_financiado'),
		prazoMeses: integer('prazo_meses').notNull(),
		parcelaEstimada: dinheiro('parcela_estimada'),
		registradaPor: uuid('registrada_por')
			.notNull()
			.references(() => usuario.id),
		registradaEm: timestamp('registrada_em', { withTimezone: true }).notNull().defaultNow(),
	},
	t => [
		index('simulacao_processo_idx').on(t.processoId, t.registradaEm),
		check(
			'simulacao_valores_check',
			sql`${t.valorUnidade} >= 0 and ${t.rendaConsiderada} >= 0 and ${t.entrada} >= 0 and ${t.subsidio} >= 0 and ${t.fgts} >= 0 and ${t.valorFinanciado} > 0 and ${t.parcelaEstimada} > 0 and ${t.prazoMeses} between 1 and 420`,
		),
	],
).enableRLS()
export const retornoCaixa = pgTable(
	'retorno_caixa',
	{
		id: uuid('id').primaryKey(),
		processoId: uuid('processo_id')
			.notNull()
			.references(() => processoCaixa.id),
		tipo: tipoRetorno('tipo').notNull(),
		descricao: text('descricao').notNull(),
		recebidoEm: timestamp('recebido_em', { withTimezone: true }).notNull(),
		registradoPor: uuid('registrado_por')
			.notNull()
			.references(() => usuario.id),
		resolvidoEm: timestamp('resolvido_em', { withTimezone: true }),
		resolvidoPor: uuid('resolvido_por').references(() => usuario.id),
	},
	t => [
		index('retorno_caixa_processo_idx').on(t.processoId, t.recebidoEm),
		check(
			'retorno_caixa_resolucao_check',
			sql`(${t.resolvidoEm} is null and ${t.resolvidoPor} is null) or (${t.tipo} = 'EXIGENCIA' and ${t.resolvidoEm} is not null and ${t.resolvidoPor} is not null)`,
		),
	],
).enableRLS()
