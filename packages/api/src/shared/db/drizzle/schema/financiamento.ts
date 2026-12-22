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
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core'
import { negociacao } from './negociacao'
import { usuario } from './usuario'
export const etapaProcesso = pgEnum('etapa_processo_caixa', [
	'DOCUMENTOS_RECEBIDOS',
	'ANALISE_CREDITO',
	'SIMULACAO',
	'AGUARDANDO_ASSINATURA',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'INCONFORME',
	'CONFORME',
	'CANCELADO',
	'CREDITO_NAO_APROVADO',
])

/** O resultado da análise de crédito (task 65). O domínio (`ResultadoAnaliseCredito`) é espelho disto. */
export const resultadoAnaliseCredito = pgEnum('resultado_analise_credito', [
	'APROVADO_30',
	'APROVADO_25',
	'RECUSADO',
	'CONDICIONADO',
])

/** Em conformidade ou não (entrevista de 23/09). */
export const tipoRetorno = pgEnum('tipo_retorno_caixa', ['CONFORMIDADE', 'INCONFORMIDADE'])

/** As etapas terminais. O domínio (`ETAPAS_ENCERRADAS_PROCESSO` em `@financiamento/enums`) é espelho disto. */
export const ETAPAS_ENCERRADAS_PROCESSO = [
	'CONFORME',
	'CANCELADO',
	'CREDITO_NAO_APROVADO',
] as const satisfies readonly (typeof etapaProcesso.enumValues)[number][]

/**
 * O índice do processo vivo e o CHECK do encerramento se escrevem na forma positiva: etapa nova
 * que ninguém classificar não entra como viva por omissão.
 */
export const ETAPAS_VIVAS_PROCESSO = [
	'DOCUMENTOS_RECEBIDOS',
	'ANALISE_CREDITO',
	'SIMULACAO',
	'AGUARDANDO_ASSINATURA',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'INCONFORME',
] as const satisfies readonly (typeof etapaProcesso.enumValues)[number][]
const vivas = sql.raw(ETAPAS_VIVAS_PROCESSO.map(e => `'${e}'`).join(', '))

/**
 * Os bancos do envio (task 33). O domínio (`Banco` em `@financiamento/enums`) é espelho disto. `text` com
 * `CHECK`, e não `pgEnum`: acrescentar banco é trocar o check, sem `ALTER TYPE` fora de transação.
 */
export const BANCOS_DO_PROCESSO = ['CAIXA', 'BANCO_DO_BRASIL', 'BRADESCO', 'ITAU', 'SANTANDER'] as const
const bancos = sql.raw(BANCOS_DO_PROCESSO.map(b => `'${b}'`).join(', '))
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
		/** O banco para onde a documentação foi (task 33): gravado no envio, nulo antes dele. */
		banco: text('banco'),
		abertoPor: uuid('aberto_por')
			.notNull()
			.references(() => usuario.id),
		criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
		encerradoEm: timestamp('encerrado_em', { withTimezone: true }),
		/**
		 * A análise de crédito (task 65): as quatro colunas andam juntas, nulas até o registro. O
		 * processo aberto antes da task passou dos documentos à simulação sem elas, e continua assim.
		 */
		creditoResultado: resultadoAnaliseCredito('credito_resultado'),
		/** Só no condicionado: a condição, aparada, de 2 a 500 caracteres (`CONDICAO_DO_CREDITO`). */
		creditoCondicao: text('credito_condicao'),
		creditoEm: timestamp('credito_em', { withTimezone: true }),
		creditoPor: uuid('credito_por').references(() => usuario.id),
		/**
		 * O que o correspondente anexa à análise (task 96, reunião de 08/10), em qualquer resultado e
		 * opcional: a descrição, aparada, até 1000 caracteres (`DESCRICAO_DA_ANALISE`), e o print, com a
		 * chave no bucket de documentos e o tipo. Só existem com a análise registrada.
		 */
		creditoDescricao: text('credito_descricao'),
		creditoPrintChave: text('credito_print_chave'),
		creditoPrintTipo: text('credito_print_tipo'),
		/**
		 * Os quatro marcos da etapa de assinatura (task 03), cada um com quando e quem. Nulos até o
		 * registro, e no processo de antes da task. 1: o corretor registrou o aceite do cliente.
		 */
		aceiteEm: timestamp('aceite_em', { withTimezone: true }),
		aceitePor: uuid('aceite_por').references(() => usuario.id),
		/** 2: o correspondente liberou o formulário em branco; `chave` é o arquivo no bucket de documentos. */
		formularioChave: text('formulario_chave'),
		formularioEm: timestamp('formulario_em', { withTimezone: true }),
		formularioPor: uuid('formulario_por').references(() => usuario.id),
		/** 3: a entrevista da renda informal, que o corretor marca. */
		entrevistaEm: timestamp('entrevista_em', { withTimezone: true }),
		entrevistaPor: uuid('entrevista_por').references(() => usuario.id),
		/** 4: o formulário assinado chegou em mãos. Destrava o envio à Caixa. */
		assinadoEm: timestamp('assinado_em', { withTimezone: true }),
		assinadoPor: uuid('assinado_por').references(() => usuario.id),
		/**
		 * O PDF assinado, quando quem registrou o marco 4 o subiu (o corretor, task 88). Nulo quando o
		 * correspondente só registrou, como na task 03.
		 */
		assinadoChave: text('assinado_chave'),
	},
	t => [
		uniqueIndex('processo_caixa_negociacao_vivo_unico')
			.on(t.negociacaoId)
			.where(sql`${t.etapa} in (${vivas})`),
		uniqueIndex('processo_caixa_protocolo_unico').on(t.protocolo).where(sql`${t.protocolo} is not null`),
		check('processo_caixa_encerramento_check', sql`(${t.etapa} in (${vivas})) = (${t.encerradoEm} is null)`),
		/**
		 * Task 33: um banco da lista, e todo processo enviado tem o seu. O envio feito por fora pela gerente (revisões da
		 * #441, 0086) grava a data e o banco `CAIXA` e pode não ter protocolo: o `CHECK` que o exigia no envio saiu, e o
		 * protocolo aparado é conferido no domínio.
		 */
		check('processo_caixa_banco_check', sql`${t.banco} is null or ${t.banco} in (${bancos})`),
		check('processo_caixa_banco_no_envio_check', sql`${t.enviadoEm} is null or ${t.banco} is not null`),
		check(
			'processo_caixa_credito_check',
			sql`(${t.creditoResultado} is null) = (${t.creditoEm} is null) and (${t.creditoResultado} is null) = (${t.creditoPor} is null) and (${t.creditoCondicao} is not null) = coalesce(${t.creditoResultado} = 'CONDICIONADO', false) and (${t.creditoCondicao} is null or (${t.creditoCondicao} = trim(${t.creditoCondicao}) and char_length(${t.creditoCondicao}) between 2 and 500))`,
		),
		/** O crédito que cada etapa admite, o mesmo de `creditoCabeNaEtapa` no domínio. */
		check(
			'processo_caixa_credito_etapa_check',
			sql`case ${t.etapa} when 'DOCUMENTOS_RECEBIDOS' then ${t.creditoResultado} is null when 'ANALISE_CREDITO' then coalesce(${t.creditoResultado} in ('APROVADO_30', 'APROVADO_25'), false) when 'CREDITO_NAO_APROVADO' then coalesce(${t.creditoResultado} in ('RECUSADO', 'CONDICIONADO'), false) else ${t.creditoResultado} is null or ${t.creditoResultado} in ('APROVADO_30', 'APROVADO_25') end`,
		),
		/** Cada marco anda inteiro: o quando e o quem juntos (e, no formulário, o arquivo também). */
		check(
			'processo_caixa_marcos_check',
			sql`(${t.aceiteEm} is null) = (${t.aceitePor} is null) and (${t.entrevistaEm} is null) = (${t.entrevistaPor} is null) and (${t.assinadoEm} is null) = (${t.assinadoPor} is null) and (${t.formularioChave} is null) = (${t.formularioEm} is null) and (${t.formularioChave} is null) = (${t.formularioPor} is null)`,
		),
		/**
		 * O mesmo de `marcosCabemNaEtapa` no domínio: marco só da etapa de assinatura em diante (o
		 * cancelado vem de qualquer uma), e sem formulário não há assinado.
		 */
		check(
			'processo_caixa_marcos_etapa_check',
			sql`(${t.aceiteEm} is null and ${t.formularioEm} is null and ${t.entrevistaEm} is null and ${t.assinadoEm} is null or ${t.etapa} in ('AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME', 'CONFORME', 'CANCELADO')) and (${t.assinadoEm} is null or ${t.formularioEm} is not null)`,
		),
		/**
		 * Os anexos da análise (task 96): só com a análise registrada, a chave e o tipo juntos, a descrição
		 * aparada e no tamanho, e o print deste processo. O formato inteiro da chave é do domínio.
		 */
		check(
			'processo_caixa_credito_anexos_check',
			sql`(${t.creditoPrintChave} is null) = (${t.creditoPrintTipo} is null) and (${t.creditoResultado} is not null or (${t.creditoDescricao} is null and ${t.creditoPrintChave} is null)) and (${t.creditoDescricao} is null or (${t.creditoDescricao} = trim(${t.creditoDescricao}) and char_length(${t.creditoDescricao}) between 1 and 1000))`,
		),
		check(
			'processo_caixa_print_do_processo',
			sql`${t.creditoPrintChave} is null or ${t.creditoPrintChave} like 'analise/' || ${t.id}::text || '/%'`,
		),
		/** O arquivo é deste processo: o do cliente A nunca vira o formulário do B. O formato inteiro é do domínio. */
		check(
			'processo_caixa_formulario_do_processo',
			sql`${t.formularioChave} is null or ${t.formularioChave} like 'formulario/' || ${t.id}::text || '/%'`,
		),
		/** O PDF assinado (task 88): só com o marco 4, deste processo, e não o formulário em branco. */
		check(
			'processo_caixa_assinado_do_processo',
			sql`${t.assinadoChave} is null or (${t.assinadoEm} is not null and ${t.assinadoChave} like 'formulario/' || ${t.id}::text || '/%' and ${t.assinadoChave} is distinct from ${t.formularioChave})`,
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
export const retornoCaixa = pgTable(
	'retorno_caixa',
	{
		id: uuid('id').primaryKey(),
		processoId: uuid('processo_id')
			.notNull()
			.references(() => processoCaixa.id),
		tipo: tipoRetorno('tipo').notNull(),
		/** Inconformidade passada ao corretor: vira a pendência dele, e só ela se resolve. */
		abrePendencia: boolean('abre_pendencia').notNull().default(false),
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
			sql`(${t.resolvidoEm} is null and ${t.resolvidoPor} is null) or (${t.abrePendencia} and ${t.resolvidoEm} is not null and ${t.resolvidoPor} is not null)`,
		),
		check('retorno_caixa_pendencia_check', sql`not (${t.tipo} = 'CONFORMIDADE' and ${t.abrePendencia})`),
	],
).enableRLS()
