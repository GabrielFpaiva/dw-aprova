import { sql } from 'drizzle-orm'
import { check, index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { usuario } from './usuario'

/**
 * O acompanhamento comercial de um bloqueio.
 *
 * `cliente_id` é unique: o bloqueio só acontece saindo de CPF_INFORMADO e a jornada não
 * volta para lá, então a mesma pessoa não é bloqueada duas vezes.
 *
 * `motivo_liberacao`, `liberado_por` e `liberado_em` nasceram como o rastro da regra de
 * auditoria antes de `EventoAuditoria` existir. Continuam — a liberação também grava em
 * `evento_auditoria`, que é o que a auditoria consulta (spec `2026-09-18-auditoria-design.md`).
 * `text` no motivo porque é texto livre que o
 * corretor escreve, e cortar em 255 seria arbitrário.
 *
 * As três colunas seguem nuláveis porque lead que nunca foi liberado não tem o que gravar
 * nelas; o `CHECK` é que amarra as duas coisas — RECUPERADO sem rastro não entra na tabela.
 * A entidade já garante isso pela `liberar()`, mas ela não é o único caminho até a linha: a
 * API fala com o banco pela service role, e um `UPDATE` fora do domínio passaria batido.
 */
export const lead = pgTable(
	'lead',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.unique()
			.references(() => cliente.id),
		estado: varchar('estado', { length: 24 }).notNull(),
		motivoLiberacao: text('motivo_liberacao'),
		liberadoPor: uuid('liberado_por').references(() => usuario.id),
		liberadoEm: timestamp('liberado_em', { withTimezone: true }),
		/**
		 * De onde o lead veio e o que o corretor anotou no "Novo lead" do Hub (decisão do Gabriel,
		 * 30/09). Opcionais: o lead que o app abre e o antigo não têm. A lista da origem é o enum
		 * `OrigemDoLead`, repetida no CHECK pelo mesmo motivo do CHECK do rastro.
		 */
		origem: varchar('origem', { length: 16 }),
		observacao: varchar('observacao', { length: 500 }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('lead_estado_idx').on(table.estado),
		check(
			'lead_recuperado_exige_rastro',
			sql`${table.estado} <> 'RECUPERADO' or (${table.motivoLiberacao} is not null and ${table.liberadoPor} is not null and ${table.liberadoEm} is not null)`,
		),
		check(
			'lead_origem_valida',
			sql`${table.origem} is null or ${table.origem} in ('INDICACAO', 'PLANTAO_LOJA', 'INSTAGRAM', 'FACEBOOK', 'WHATSAPP', 'SITE', 'OUTRO')`,
		),
	],
).enableRLS()
