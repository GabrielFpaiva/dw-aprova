import { sql } from 'drizzle-orm'
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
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
 * `encerrada_em` é a data de que a regra de LGPD do acesso de 30 dias vai precisar quando
 * `AcessoDocumento` existir.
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
		motivoEncerramento: text('motivo_encerramento'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('negociacao_unidade_ativa_unica')
			.on(table.unidadeId)
			.where(sql`${table.etapa} not in ('IMOVEL_ENTREGUE', 'CANCELADA')`),
		uniqueIndex('negociacao_cliente_ativa_unica')
			.on(table.clienteId)
			.where(sql`${table.etapa} not in ('IMOVEL_ENTREGUE', 'CANCELADA')`),
		/** A carga do correspondente é `count(*)` por este id, e é lida a cada distribuição. */
		index('negociacao_correspondente_idx').on(table.correspondenteId),
		index('negociacao_corretor_idx').on(table.corretorId),
	],
).enableRLS()
