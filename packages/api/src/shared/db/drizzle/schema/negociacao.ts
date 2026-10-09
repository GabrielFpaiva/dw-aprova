import { sql } from 'drizzle-orm'
import {
	check,
	index,
	numeric,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { empreendimento, preferenciaAndar, unidade } from './estoque'
import { interesse } from './interesse'
import { usuario } from './usuario'

export const etapaNegociacao = pgEnum('etapa_negociacao', [
	'INICIADA',
	'FINANCIAMENTO_EM_ANDAMENTO',
	'CONTRATO_ASSINADO',
	'IMOVEL_ENTREGUE',
	'CANCELADA',
])

/**
 * As duas etapas que encerram a negociação. "Negociação ativa" é a negação desta lista —
 * nos índices únicos parciais abaixo e em toda consulta que filtra por ativas.
 *
 * Mora aqui, junto da tabela, e não só em `ETAPAS_TERMINAIS` do domínio, porque quem
 * consulta esta tabela de fora do módulo `negociacao` — o `cliente`, que alcança o
 * correspondente através dela — não importa `@negociacao/*`: a dependência entre módulos
 * aponta num sentido só. O teste `EtapaNegociacao.test.ts` prova que as duas listas não
 * divergiram.
 */
export const ETAPAS_ENCERRADAS = [
	'IMOVEL_ENTREGUE',
	'CANCELADA',
] as const satisfies readonly (typeof etapaNegociacao.enumValues)[number][]

/** O mesmo texto que os índices parciais carregam no snapshot da migration. */
const ETAPAS_ENCERRADAS_SQL = ETAPAS_ENCERRADAS.map(etapa => `'${etapa}'`).join(', ')

/**
 * A venda, do bloqueio da unidade à entrega das chaves.
 *
 * **Dois índices únicos parciais, e cada um responde a uma pergunta diferente.** O de
 * unidade é a regra que o `docs/dw-hub-infra-backlog.md` manda garantir no banco: dois
 * corretores clicando quase juntos leem "disponível" antes de qualquer um gravar, e quem
 * arbitra é o índice, não o `SELECT`. O de cliente sustenta a tela 20 do Hub e a rota do
 * app, ambas no singular — se a DW passar a admitir um cliente negociando dois imóveis, é
 * este que cai, e nada mais muda.
 *
 * `correspondente_id` é nulável de propósito: quando nenhum correspondente está disponível,
 * a negociação nasce sem dono e entra na fila de decisão do administrador. Atribuir a
 * alguém inativo para "não travar" mandaria o processo para quem não vai olhar para ele.
 *
 * `encerrada_em` é quando a negociação acabou; `acesso_corretor_ate` é até quando o corretor
 * ainda alcança os documentos, gravado no mesmo instante com o prazo da `G05` que valia ali. A
 * regra de LGPD compara só esta data: mudar o prazo depois não mexe em quem já encerrou (spec
 * `2026-09-23-prazo-de-acesso-editavel-design.md`). O `CHECK` amarra as duas — encerrada sem
 * data de acesso seria acesso eterno ou nenhum, conforme quem lê.
 *
 * **A venda (task 70, migration 0057).** `contrato_assinado_em`, `vgv`, `comissao_percentual` e
 * `comissao` são gravados juntos, uma vez, na assinatura do contrato: o VGV é o valor da unidade
 * naquele instante e a comissão é VGV × o percentual da `G05` naquele instante (decisão 11 da
 * supertask de 29/09). Mudar o preço da unidade ou o percentual depois não mexe aqui. Sem percentual
 * definido, a venda fica sem comissão. O contrato de antes da 0057 sem evento de auditoria fica sem
 * venda; a conta da comissão mora só na entidade (`comissaoDe`), e quem soma lê o gravado.
 *
 * **O vendedor (task 73, migration 0062).** `vendedor_id` é o corretor da negociação no instante da
 * assinatura, gravado junto com a venda, e nunca muda: a transferência de carteira e a saída do
 * corretor mexem em `corretor_id` (o dono da negociação viva), não em quem vendeu (decisão do Pablo
 * de 30/09). O painel de desempenho conta a venda por ele. Só existe com contrato (`CHECK`); o nulo
 * com contrato é o que a API de antes assinou com a 0062 já aplicada, até o backfill rodar de novo.
 */
export const negociacao = pgTable(
	'negociacao',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		/**
		 * Task 93: a negociação nova tem o prédio e a preferência de andar, sem unidade; a de antes guarda
		 * a unidade (só leitura), e o empreendimento veio dela na migration. Sem unidade, nada sai do estoque.
		 */
		empreendimentoId: uuid('empreendimento_id')
			.notNull()
			.references(() => empreendimento.id)
			/**
			 * Sem empreendimento na escrita, vai nulo e o gatilho `empreendimento_pela_unidade` (0064) o deriva da
			 * unidade: é a escrita do que tem unidade (a API de antes, os testes que semeiam unidade). Sem os dois,
			 * o NOT NULL recusa.
			 */
			.$defaultFn(() => null as unknown as string),
		preferenciaAndar: preferenciaAndar('preferencia_andar'),
		unidadeId: uuid('unidade_id').references(() => unidade.id),
		corretorId: uuid('corretor_id')
			.notNull()
			.references(() => usuario.id),
		interesseId: uuid('interesse_id')
			.notNull()
			.references(() => interesse.id),
		correspondenteId: uuid('correspondente_id').references(() => usuario.id),
		etapa: etapaNegociacao('etapa').notNull().default('INICIADA'),
		encerradaEm: timestamp('encerrada_em', { withTimezone: true }),
		acessoCorretorAte: timestamp('acesso_corretor_ate', { withTimezone: true }),
		motivoEncerramento: text('motivo_encerramento'),
		contratoAssinadoEm: timestamp('contrato_assinado_em', { withTimezone: true }),
		vgv: numeric('vgv', { precision: 12, scale: 2 }),
		comissaoPercentual: numeric('comissao_percentual', { precision: 5, scale: 2 }),
		comissao: numeric('comissao', { precision: 12, scale: 2 }),
		vendedorId: uuid('vendedor_id').references(() => usuario.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('negociacao_unidade_ativa_unica')
			.on(table.unidadeId)
			.where(sql`${table.etapa} not in (${sql.raw(ETAPAS_ENCERRADAS_SQL)})`),
		uniqueIndex('negociacao_cliente_ativa_unica')
			.on(table.clienteId)
			.where(sql`${table.etapa} not in (${sql.raw(ETAPAS_ENCERRADAS_SQL)})`),
		/** A carga do correspondente é `count(*)` por este id, e é lida a cada distribuição. */
		index('negociacao_correspondente_idx').on(table.correspondenteId),
		index('negociacao_corretor_idx').on(table.corretorId),
		index('negociacao_empreendimento_idx').on(table.empreendimentoId),
		check(
			'negociacao_acesso_do_corretor_no_encerramento',
			sql`(${table.encerradaEm} is null) = (${table.acessoCorretorAte} is null)`,
		),
		/** "Venda do mês" (task 73) é o contrato assinado no mês. */
		index('negociacao_contrato_assinado_em_idx').on(table.contratoAssinadoEm),
		check(
			'negociacao_venda_inteira',
			sql`(${table.contratoAssinadoEm} is null) = (${table.vgv} is null) and (${table.comissaoPercentual} is null) = (${table.comissao} is null) and (${table.comissaoPercentual} is null or ${table.vgv} is not null)`,
		),
		check(
			'negociacao_venda_positiva',
			sql`${table.vgv} > 0 and ${table.comissaoPercentual} > 0 and ${table.comissaoPercentual} <= 100 and ${table.comissao} >= 0`,
		),
		/** O vendedor nasce com o contrato (task 73); o contrato de antes o ganha no backfill da 0062. */
		check(
			'negociacao_vendedor_so_com_contrato',
			sql`${table.vendedorId} is null or ${table.contratoAssinadoEm} is not null`,
		),
		check(
			'negociacao_venda_depois_do_contrato',
			sql`${table.vgv} is null or ${table.etapa} in ('CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE', 'CANCELADA')`,
		),
	],
).enableRLS()
