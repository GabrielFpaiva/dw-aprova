import { sql } from 'drizzle-orm'
import { check, integer, pgTable, smallint, timestamp, uuid } from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * Os prazos da tela `G05 · Regras operacionais`, que o administrador geral edita. Uma linha só
 * (`id = 1`): a regra vale para a imobiliária inteira.
 *
 * Sem linha, quem lê aplica os padrões do pen — lead sem contato 2 dias, processo parado 10,
 * cliente sem contato 7, acesso do corretor após o fim 30. Só as regras que alguém lê; as outras da `G05` entram quando alguém as
 * ler. Specs `2026-09-22-rotinas-periodicas-design.md` e `2026-09-23-regras-operacionais-design.md`.
 *
 * O teto de 365 dias não é arbitrário: prazo de alerta acima de um ano não é regra operacional, é
 * desligar o alerta — e isso é a `G04`.
 *
 * `atualizada_por` é nulo enquanto ninguém salvou a tela. Sem cascata: quem saiu da equipe
 * continua sendo quem alterou (o nome também fica no evento de auditoria).
 */
export const regraOperacional = pgTable(
	'regra_operacional',
	{
		id: smallint('id').primaryKey().default(1),
		leadSemContatoDias: integer('lead_sem_contato_dias').notNull().default(2),
		processoParadoDias: integer('processo_parado_dias').notNull().default(10),
		clienteSemContatoDias: integer('cliente_sem_contato_dias').notNull().default(7),
		acessoAposFimDias: integer('acesso_apos_fim_dias').notNull().default(30),
		atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadaPor: uuid('atualizada_por').references(() => usuario.id),
	},
	t => [
		check('regra_operacional_linha_unica', sql`${t.id} = 1`),
		check(
			'regra_operacional_prazos_positivos',
			sql`${t.leadSemContatoDias} between 1 and 365 and ${t.processoParadoDias} between 1 and 365 and ${t.clienteSemContatoDias} between 1 and 365 and ${t.acessoAposFimDias} between 1 and 365`,
		),
	],
).enableRLS()
