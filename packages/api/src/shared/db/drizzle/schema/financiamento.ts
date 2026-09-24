import { sql } from 'drizzle-orm'
import {
	boolean,
	check,
	date,
	index,
	integer,
	numeric,
	pgEnum,
	pgTable,
	primaryKey,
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
	'DESISTENCIA',
])
export const tipoRetorno = pgEnum('tipo_retorno_caixa', [
	'EXIGENCIA',
	'APROVACAO',
	'RECUSA',
	'CONTRATO_EMITIDO',
])
export const ETAPAS_ENCERRADAS_PROCESSO = [
	'CONTRATO_ASSINADO',
	'RECUSADO',
	'DESISTENCIA',
] as const satisfies readonly (typeof etapaProcesso.enumValues)[number][]

/**
 * O complemento de `ETAPAS_ENCERRADAS_PROCESSO`: o processo que ocupa a vaga de "vivo" da
 * negociação. O índice e o CHECK abaixo saem **desta** lista, na forma positiva, pelo motivo
 * registrado em `documento.ts` (`SITUACOES_VIVAS_NO_INDICE`): `ALTER TYPE ... ADD VALUE` e o uso do
 * rótulo novo não cabem na mesma transação (`check_safe_enum_use`), e `::text` não serve em
 * predicado de índice. Escrito como `in (…vivas…)`, o predicado só cita rótulos que já existiam,
 * e acrescentar uma etapa terminal (como `DESISTENCIA`, 24/09) é migration comum.
 * `Financiamento.test.ts` prova que as duas listas particionam o enum.
 */
export const ETAPAS_VIVAS_PROCESSO = [
	'DOCUMENTOS_RECEBIDOS',
	'SIMULACAO',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'PENDENCIA',
	'APROVADO',
	'CONTRATO_EMITIDO',
] as const satisfies readonly (typeof etapaProcesso.enumValues)[number][]
const vivas = sql.raw(ETAPAS_VIVAS_PROCESSO.map(e => `'${e}'`).join(', '))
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
			.where(sql`${t.etapa} in (${vivas})`),
		uniqueIndex('processo_caixa_protocolo_unico').on(t.protocolo).where(sql`${t.protocolo} is not null`),
		check('processo_caixa_encerramento_check', sql`(${t.etapa} in (${vivas})) = (${t.encerradoEm} is null)`),
		check(
			'processo_caixa_envio_check',
			sql`(${t.enviadoEm} is null or ${t.protocolo} is not null) and (${t.protocolo} is null or length(trim(${t.protocolo})) > 0)`,
		),
	],
).enableRLS()
const dinheiro = (nome: string) => numeric(nome, { precision: 12, scale: 2 }).notNull()
const percentual = (nome: string) => numeric(nome, { precision: 5, scale: 2 })
/** Os textos que o PDF do simulador traz: aparados e até 120 caracteres, como a entidade exige. */
const TEXTOS_DA_SIMULACAO = [
	'sistema_amortizacao',
	'seguradora',
	'tipo_pagamento',
	'juros_nominais',
	'juros_efetivos',
	'tipo_pessoa',
	'tipo_financiamento',
	'cidade',
	'item_produto',
] as const
const PERGUNTAS_DA_SIMULACAO = [
	'fgts_tres_anos',
	'subsidio_anterior',
	'relacionamento_caixa',
	'servidor_publico',
	'credito_salario_ou_previdencia',
	'mais_de_um_comprador',
	'lote_alienado',
] as const
/**
 * Uma linha por simulação, append-only. As colunas do PDF (spec `2026-09-24-simulacao-pdf-caixa-design.md`)
 * aceitam nulo: a simulação registrada antes delas continua válida, e a obrigatoriedade é da entidade.
 * O `fgts` saiu do modelo na 0035: FGTS é documento do cliente (`TipoDocumento.FGTS`), não valor da
 * operação.
 */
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
		/**
		 * Em desuso: nenhum código desta versão lê ou grava. A coluna fica, nula, porque a migration roda
		 * no `preDeployCommand` enquanto a versão anterior ainda atende e ainda lê `s.fgts` (review do
		 * PR #78). Apagar a coluna é uma migration própria, num deploy depois deste.
		 */
		fgts: numeric('fgts', { precision: 12, scale: 2 }),
		valorFinanciado: dinheiro('valor_financiado'),
		prazoMeses: integer('prazo_meses').notNull(),
		parcelaEstimada: dinheiro('parcela_estimada'),
		registradaPor: uuid('registrada_por')
			.notNull()
			.references(() => usuario.id),
		registradaEm: timestamp('registrada_em', { withTimezone: true }).notNull().defaultNow(),
		valorAvaliacao: numeric('valor_avaliacao', { precision: 12, scale: 2 }),
		cotaMaximaPct: percentual('cota_maxima_pct'),
		comprometimentoRendaPct: percentual('comprometimento_renda_pct'),
		prazoMaximoMeses: integer('prazo_maximo_meses'),
		carenciaMeses: integer('carencia_meses'),
		sistemaAmortizacao: text('sistema_amortizacao'),
		seguradora: text('seguradora'),
		tipoPagamento: text('tipo_pagamento'),
		jurosNominais: text('juros_nominais'),
		jurosEfetivos: text('juros_efetivos'),
		descontoJurosPct: percentual('desconto_juros_pct'),
		tipoPessoa: text('tipo_pessoa'),
		tipoFinanciamento: text('tipo_financiamento'),
		cidade: text('cidade'),
		itemProduto: text('item_produto'),
		prazoConstrucaoMeses: integer('prazo_construcao_meses'),
		/** Quando a Caixa simulou; `registrada_em` é quando foi lançada no Hub. */
		dataSimulacao: date('data_simulacao'),
		fgtsTresAnos: boolean('fgts_tres_anos'),
		subsidioAnterior: boolean('subsidio_anterior'),
		relacionamentoCaixa: boolean('relacionamento_caixa'),
		servidorPublico: boolean('servidor_publico'),
		creditoSalarioOuPrevidencia: boolean('credito_salario_ou_previdencia'),
		maisDeUmComprador: boolean('mais_de_um_comprador'),
		loteAlienado: boolean('lote_alienado'),
		/**
		 * O PDF do simulador, no bucket de documentos. Sem o nome original: o nome do arquivo é o nome
		 * do cliente (spec, "Em aberto" 2), e o cliente vem do processo, nunca do PDF.
		 */
		pdfChave: text('pdf_chave'),
		pdfTipo: text('pdf_tipo'),
		pdfTamanhoBytes: integer('pdf_tamanho_bytes'),
	},
	t => [
		index('simulacao_processo_idx').on(t.processoId, t.registradaEm),
		check(
			'simulacao_valores_check',
			sql`${t.valorUnidade} >= 0 and ${t.rendaConsiderada} >= 0 and ${t.entrada} >= 0 and ${t.subsidio} >= 0 and ${t.valorFinanciado} > 0 and ${t.parcelaEstimada} > 0 and ${t.prazoMeses} between 1 and 420`,
		),
		check(
			'simulacao_campos_do_pdf_check',
			sql`(${t.valorAvaliacao} is null or ${t.valorAvaliacao} >= 0)
				and (${t.cotaMaximaPct} is null or ${t.cotaMaximaPct} between 0 and 100)
				and (${t.comprometimentoRendaPct} is null or ${t.comprometimentoRendaPct} between 0 and 100)
				and (${t.descontoJurosPct} is null or ${t.descontoJurosPct} between 0 and 100)
				and (${t.prazoMaximoMeses} is null or ${t.prazoMaximoMeses} between 1 and 420)
				and (${t.carenciaMeses} is null or ${t.carenciaMeses} between 0 and 420)
				and (${t.prazoConstrucaoMeses} is null or ${t.prazoConstrucaoMeses} between 0 and 420)`,
		),
		check(
			'simulacao_textos_check',
			sql.raw(
				TEXTOS_DA_SIMULACAO.map(
					c => `("${c}" is null or (length("${c}") between 1 and 120 and "${c}" = btrim("${c}")))`,
				).join(' and '),
			),
		),
		/** As sete respostas vêm juntas: ou é simulação do PDF, ou é antiga e não tem nenhuma. */
		check(
			'simulacao_perguntas_check',
			sql.raw(
				`(${PERGUNTAS_DA_SIMULACAO.map(c => `"${c}" is null`).join(' and ')}) or (${PERGUNTAS_DA_SIMULACAO.map(c => `"${c}" is not null`).join(' and ')})`,
			),
		),
		/** Os `is not null` são de propósito: `pdf_tipo = …` com o tipo nulo dá NULL, e CHECK com NULL passa. */
		check(
			'simulacao_pdf_check',
			sql`(${t.pdfChave} is null and ${t.pdfTipo} is null and ${t.pdfTamanhoBytes} is null)
				or (${t.pdfChave} is not null and ${t.pdfTipo} is not null and ${t.pdfTamanhoBytes} is not null
					and ${t.pdfTipo} = 'application/pdf' and ${t.pdfTamanhoBytes} > 0)`,
		),
		/** O PDF subido no processo de um cliente nunca vira a simulação do processo de outro. */
		check(
			'simulacao_pdf_do_processo',
			sql`${t.pdfChave} is null or ${t.pdfChave} like 'simulacao/' || ${t.processoId}::text || '/%'`,
		),
		/** Um arquivo, uma simulação: o duplo clique no "Salvar" não grava duas. */
		uniqueIndex('simulacao_pdf_chave_unico').on(t.pdfChave).where(sql`${t.pdfChave} is not null`),
	],
).enableRLS()
/**
 * Os proponentes da tabela do PDF, em ordem. Nascimento e renda são dado pessoal. As participações
 * não precisam somar 100: a entidade não fecha a conta da Caixa.
 */
export const simulacaoProponente = pgTable(
	'simulacao_proponente',
	{
		simulacaoId: uuid('simulacao_id')
			.notNull()
			.references(() => simulacao.id, { onDelete: 'cascade' }),
		ordem: integer('ordem').notNull(),
		nascimento: date('nascimento').notNull(),
		renda: numeric('renda', { precision: 12, scale: 2 }).notNull(),
		participacaoPct: numeric('participacao_pct', { precision: 5, scale: 2 }).notNull(),
	},
	t => [
		primaryKey({ columns: [t.simulacaoId, t.ordem] }),
		check(
			'simulacao_proponente_check',
			sql`${t.ordem} >= 1 and ${t.renda} >= 0 and ${t.participacaoPct} > 0 and ${t.participacaoPct} <= 100`,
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
