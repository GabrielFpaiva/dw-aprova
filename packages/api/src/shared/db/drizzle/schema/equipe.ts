import { sql } from 'drizzle-orm'
import { char, check, index, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { checksDosDadosDoCorretor, colunasDosDadosDoCorretor } from './dadosDoCorretor'
import { usuario } from './usuario'

/**
 * O convite pendente para entrar na equipe.
 *
 * `token_hash` e não o token: vazar esta tabela não pode entregar convite utilizável. É
 * SHA-256 em hex, daí `char(64)` — tamanho fixo, porque hash não varia de tamanho.
 *
 * `aceito_em` nulo é o que define "pendente", e é o que separa `CONVITE_JA_UTILIZADO` de
 * `CONVITE_EXPIRADO`. Convite aceito não é apagado: ele é o registro de quando cada pessoa
 * entrou, e a tabela `usuario` não guarda isso.
 *
 * O índice único é **parcial** — um convite pendente por endereço. Sem o `where`, ninguém
 * poderia ser reconvidado depois de sair da empresa, porque o convite antigo, já aceito,
 * seguiria ocupando o e-mail.
 *
 * `enableRLS()` sem policy pelo mesmo motivo de `usuario`: fecha a tabela para a Data API do
 * Supabase, que expõe o schema `public` para a chave `anon` que vai no front. Aqui isso
 * importa mais que na maioria — a tabela guarda o que decide quem entra na equipe.
 *
 * `creci`, `whatsapp` e `cpf` (task 64, migration 0051) só no convite de corretor, e juntos. O
 * banco não os exige do corretor: o convite pendente de antes da 0051 não os tem e precisa
 * continuar reenviável e aceitável. Quem exige no convite novo é o `Convite.create`.
 */
export const convite = pgTable(
	'convite',
	{
		id: uuid('id').primaryKey(),
		nome: varchar('nome', { length: 120 }).notNull(),
		email: varchar('email', { length: 160 }).notNull(),
		papel: varchar('papel', { length: 24 }).notNull(),
		tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		aceitoEm: timestamp('aceito_em', { withTimezone: true }),
		criadoPor: uuid('criado_por')
			.notNull()
			.references(() => usuario.id),
		...colunasDosDadosDoCorretor(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('convite_email_pendente_unico').on(table.email).where(sql`${table.aceitoEm} is null`),
		...checksDosDadosDoCorretor('convite', table),
		check('convite_dados_so_do_corretor', sql`${table.creci} is null or ${table.papel} = 'CORRETOR'`),
	],
).enableRLS()

/**
 * O rastro de cada processo que trocou de correspondente.
 *
 * Append-only, e por isso sem `updated_at`: linha de auditoria que se atualiza deixa de ser
 * auditoria. Guarda o que aconteceu, não o estado atual — quem está com o processo hoje é
 * pergunta para o processo, não para cá.
 *
 * `processo_id` não tem FK: o agregado de financiamento é de outra sprint e a tabela dele
 * ainda não existe. A coluna guarda o id assim mesmo, para que a auditoria dos movimentos
 * feitos antes daquela tabela nascer não se perca.
 *
 * `origem_id` é nulável porque processo pode estar sem dono — é justamente o caso da fila de
 * decisão do administrador, quando nenhum correspondente estava disponível na negociação.
 */
export const redistribuicao = pgTable(
	'redistribuicao',
	{
		id: uuid('id').primaryKey(),
		processoId: uuid('processo_id').notNull(),
		origemId: uuid('origem_id').references(() => usuario.id),
		destinoId: uuid('destino_id')
			.notNull()
			.references(() => usuario.id),
		movidoPor: uuid('movido_por')
			.notNull()
			.references(() => usuario.id),
		movidoEm: timestamp('movido_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('redistribuicao_processo_idx').on(table.processoId)],
).enableRLS()
