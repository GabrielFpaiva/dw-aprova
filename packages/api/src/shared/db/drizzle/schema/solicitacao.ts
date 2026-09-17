import { sql } from 'drizzle-orm'
import { pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { unidade } from './estoque'
import { negociacao } from './negociacao'
import { usuario } from './usuario'

export const tipoSolicitacao = pgEnum('tipo_solicitacao', [
	'TROCA_DE_UNIDADE',
	'CANCELAMENTO',
	/**
	 * O "Pedir ao admin" da tela B09: o acesso do corretor àquele processo já expirou e ele
	 * precisa dele de volta. Reusa esta fila em vez de abrir uma segunda — a auditoria do
	 * board em 08/09 desfez exatamente esse tipo de taxonomia dupla.
	 *
	 * O único parcial de `negociacao_id` onde `PENDENTE` não atrapalha: troca e cancelamento
	 * só existem em negociação aberta, liberação só em negociação encerrada há mais de 30
	 * dias. Os domínios não se cruzam.
	 */
	'LIBERACAO_DE_ACESSO',
])
export const estadoSolicitacao = pgEnum('estado_solicitacao', [
	'PENDENTE',
	'APROVADA',
	'RECUSADA',
	'CANCELADA',
])

/**
 * O que o corretor pede e o administrador decide: trocar a unidade ou cancelar a venda.
 *
 * A troca **pré-bloqueia** a unidade nova na abertura, então aprovar nunca falha por
 * estoque. O custo é duas unidades fora do estoque enquanto ninguém decide, e os dois
 * índices parciais abaixo são o que segura isso: um limita a uma solicitação aberta por
 * negociação, o outro impede dois corretores de pré-bloquearem a mesma unidade nova.
 *
 * `motivo` é obrigatório na abertura e `motivo_decisao` na recusa — fila de decisões sem
 * motivo é lista que ninguém consegue explicar um mês depois.
 */
export const solicitacao = pgTable(
	'solicitacao',
	{
		id: uuid('id').primaryKey(),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		tipo: tipoSolicitacao('tipo').notNull(),
		solicitanteId: uuid('solicitante_id')
			.notNull()
			.references(() => usuario.id),
		motivo: text('motivo').notNull(),
		estado: estadoSolicitacao('estado').notNull().default('PENDENTE'),
		unidadeNovaId: uuid('unidade_nova_id').references(() => unidade.id),
		decisorId: uuid('decisor_id').references(() => usuario.id),
		motivoDecisao: text('motivo_decisao'),
		decididaEm: timestamp('decidida_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('solicitacao_negociacao_pendente_unica')
			.on(table.negociacaoId)
			.where(sql`${table.estado} = 'PENDENTE'`),
		uniqueIndex('solicitacao_unidade_nova_pendente_unica')
			.on(table.unidadeNovaId)
			.where(sql`${table.estado} = 'PENDENTE'`),
	],
).enableRLS()
