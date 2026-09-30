import { sql } from 'drizzle-orm'
import { check, integer, numeric, pgTable, smallint, timestamp, uuid } from 'drizzle-orm/pg-core'
import { TETO_DE_ARQUIVO_MB } from '../../../storage/LimitesDocumento'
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
 * `tamanho_maximo_mb` é o tamanho máximo por arquivo de documento, em MB (1 MB = 1024 × 1024
 * bytes), padrão 10 como no pen. O teto do `CHECK` é o limite global de upload do Storage de
 * produção (`TETO_DE_ARQUIVO_MB`): acima dele o storage recusaria o que a API aceitou. Spec
 * `2026-09-24-limite-de-arquivo-editavel-design.md`.
 *
 * `comissao_percentual` é o percentual da comissão sobre o VGV (task 70, migration 0057), um só para
 * todos: nulo enquanto o Gerente não o definiu, e aí o contrato assinado fica sem comissão. O
 * contrato grava o percentual que valia na assinatura (`negociacao.comissao_percentual`).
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
		tamanhoMaximoMb: integer('tamanho_maximo_mb').notNull().default(10),
		comissaoPercentual: numeric('comissao_percentual', { precision: 5, scale: 2 }),
		atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadaPor: uuid('atualizada_por').references(() => usuario.id),
	},
	t => [
		check('regra_operacional_linha_unica', sql`${t.id} = 1`),
		check(
			'regra_operacional_prazos_positivos',
			sql`${t.leadSemContatoDias} between 1 and 365 and ${t.processoParadoDias} between 1 and 365 and ${t.clienteSemContatoDias} between 1 and 365 and ${t.acessoAposFimDias} between 1 and 365`,
		),
		check(
			'regra_operacional_comissao_percentual',
			sql`${t.comissaoPercentual} > 0 and ${t.comissaoPercentual} <= 100`,
		),
		check(
			'regra_operacional_tamanho_de_arquivo',
			sql`${t.tamanhoMaximoMb} between 1 and ${sql.raw(String(TETO_DE_ARQUIVO_MB))}`,
		),
	],
).enableRLS()
