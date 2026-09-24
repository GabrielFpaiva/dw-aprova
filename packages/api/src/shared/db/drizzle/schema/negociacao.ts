import { sql } from 'drizzle-orm'
import { check, index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { unidade } from './estoque'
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
 */
export const negociacao = pgTable(
	'negociacao',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		unidadeId: uuid('unidade_id')
			.notNull()
			.references(() => unidade.id),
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
		check(
			'negociacao_acesso_do_corretor_no_encerramento',
			sql`(${table.encerradaEm} is null) = (${table.acessoCorretorAte} is null)`,
		),
	],
).enableRLS()
