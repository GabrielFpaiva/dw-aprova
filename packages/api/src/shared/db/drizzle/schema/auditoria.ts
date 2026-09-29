import { sql } from 'drizzle-orm'
import { index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

export const autorTipo = pgEnum('autor_tipo', ['USUARIO', 'CLIENTE', 'SISTEMA'])

/**
 * Toda escrita da API, uma linha por ação. A tela A12 lê tudo; a aba de histórico do cliente
 * (tela 24) lê por `cliente_id`.
 *
 * Append-only de verdade, pelo mesmo caminho de `evento_documento`: o trigger
 * `evento_auditoria_append_only` da migration barra `UPDATE` e `DELETE` inclusive para
 * `postgres`, a dona da tabela e a role que a API usa. O `REVOKE` fica como defesa em
 * profundidade contra a Data API.
 *
 * **Sem FK em nenhum id.** Autor, entidade e cliente são apontados, não referenciados: a
 * auditoria tem de sobreviver a qualquer remoção, e por isso o nome e o papel do autor são
 * copiados no momento da ação (ver o comentário de `usuario`).
 *
 * `dados` é o que a ação decide e a linha da entidade não conta sozinha — o motivo da
 * liberação, a etapa de/para. O formato de cada ação é tipado em `shared/auditoria`.
 *
 * Os rastros que já existiam (`redistribuicao`, `lead.motivo_liberacao`, `evento_documento`,
 * `acesso_documento`) continuam: regras de negócio os leem. As mesmas ações passam a gravar
 * aqui também. Decidido em 18/09/2026 — spec `2026-09-18-auditoria-design.md`.
 */
export const eventoAuditoria = pgTable(
	'evento_auditoria',
	{
		id: uuid('id').primaryKey(),
		/** O `name` do usecase — estável, e já existe em cada um. */
		acao: text('acao').notNull(),
		autorTipo: autorTipo('autor_tipo').notNull(),
		autorId: uuid('autor_id'),
		autorNome: text('autor_nome'),
		autorPapel: text('autor_papel'),
		entidade: text('entidade').notNull(),
		entidadeId: uuid('entidade_id').notNull(),
		clienteId: uuid('cliente_id'),
		dados: jsonb('dados').$type<Record<string, unknown>>().notNull(),
		em: timestamp('em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('evento_auditoria_cliente_idx').on(table.clienteId, table.em),
		index('evento_auditoria_em_idx').on(table.em),
		/** A trilha de uma entidade (C02, C06, rotina de parados, task 19): sem ele, cada leitura varre a tabela. */
		index('evento_auditoria_entidade_idx').on(table.entidade, table.entidadeId, table.em),
		/**
		 * Um sinal por parada: as rotinas periódicas auditam `sinalizar_*` com `dados.desde` (o último
		 * movimento), e rodar duas vezes no mesmo dia não pode avisar duas vezes. A consulta da rotina
		 * já exclui o que foi sinalizado; este índice é quem arbitra duas execuções simultâneas.
		 */
		uniqueIndex('evento_sinal_unico')
			.on(table.acao, table.entidadeId, sql`(${table.dados} ->> 'desde')`)
			.where(sql`${table.acao} in ('sinalizar_processo_parado', 'sinalizar_cliente_sem_contato')`),
	],
).enableRLS()
