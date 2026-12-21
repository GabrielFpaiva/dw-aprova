import { sql } from 'drizzle-orm'
import { boolean, check, index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { checksDosDadosDoCorretor, colunasDosDadosDoCorretor } from './dadosDoCorretor'

/**
 * Quem opera o Hub, do lado do negócio.
 *
 * A identidade em si mora em `auth.users`, do Supabase: e-mail, senha, segundo fator e
 * sessão são responsabilidade dele. Esta tabela guarda o que é nosso — papel, código do
 * corretor e se o acesso segue valendo — usando o mesmo `id` como chave.
 *
 * Nome e e-mail ficam repetidos aqui de propósito: a tela da equipe lista pessoas o tempo
 * todo, e cruzar com outro schema em toda consulta não paga o custo.
 *
 * O `id` referencia `auth.users(id)` com `ON DELETE CASCADE`, criado na migration 0003 —
 * fora do Drizzle, porque a constraint só pode existir onde o schema `auth` existe, e o
 * ambiente local ainda roda Postgres puro. Sem ela, apagar a conta deixaria o perfil órfão:
 * a tela da equipe listaria alguém que não consegue entrar, e o unique de e-mail impediria
 * reconvidar o mesmo endereço.
 *
 * Cascata aqui não apaga histórico: o evento de auditoria guarda o nome e o papel no próprio
 * registro, em vez de apontar para esta tabela, justamente para sobreviver à saída da pessoa.
 * No dia a dia ninguém é apagado — a tela da equipe desativa, que é o `ativo` abaixo.
 *
 * `enableRLS()` sem nenhuma policy é o que fecha a tabela para a Data API do Supabase, que
 * expõe o schema `public` para as roles `anon` e `authenticated` — e a chave `anon` vai no
 * front. Sem isso, dava para ler nomes e e-mails e escrever `papel` ou `ativo` por fora da
 * API, contornando a autorização do `Handler`. A API entra com a service role, que passa
 * por cima da RLS; ninguém mais entra.
 */
export const usuario = pgTable(
	'usuario',
	{
		id: uuid('id').primaryKey(),
		nome: varchar('nome', { length: 120 }).notNull(),
		email: varchar('email', { length: 160 }).notNull().unique(),
		papel: varchar('papel', { length: 24 }).notNull(),
		/** Código permanente do corretor, usado no link que atribui o lead direto a ele. */
		codigoCorretor: varchar('codigo_corretor', { length: 16 }).unique(),
		/**
		 * Desativar aqui tira o acesso na requisição seguinte, sem esperar o token expirar.
		 * É o que a tela A11 faz ao desativar alguém da equipe.
		 */
		ativo: boolean('ativo').notNull().default(true),
		/**
		 * Quem entra no rodízio do correspondente. Só significa algo para `CORRESPONDENTE`;
		 * nos outros papéis a coluna existe e não é consultada, porque a escolha filtra por
		 * papel antes de olhar para cá.
		 *
		 * Nasce `true` para o correspondente convidado entrar na distribuição sem depender de
		 * um segundo passo que ninguém lembraria de fazer.
		 *
		 * Sem `CHECK` amarrando ao papel: o papel muda (`EditarPermissoes`) e o valor antigo
		 * fica sem efeito, o que é inofensivo e mais barato que reescrever a coluna a cada
		 * troca.
		 */
		disponivel: boolean('disponivel').notNull().default(true),
		/**
		 * A pausa do corretor na distribuição automática dos leads (plano de 21/12). Corretor ativo **recebe por padrão**:
		 * fora da distribuição só fica quem está pausado, com hora para voltar (`distribuicao_pausada_ate` no futuro).
		 * Quem pausou: `CORRETOR` (ele, pelo selo da barra: 1 h ou até a próxima abertura), `GERENTE` (na tela da
		 * equipe) ou `AUTOMATICA` (perdeu envios seguidos sem responder; volta sozinho na abertura seguinte, ou com um
		 * toque). `distribuicao_pausada_em` é quando a última pausa começou: os envios perdidos antes dela não contam de
		 * novo depois da volta. Voltar antes da hora é pôr `distribuicao_pausada_ate` no agora.
		 */
		distribuicaoPausadaEm: timestamp('distribuicao_pausada_em', { withTimezone: true }),
		distribuicaoPausadaAte: timestamp('distribuicao_pausada_ate', { withTimezone: true }),
		distribuicaoPausadaPor: varchar('distribuicao_pausada_por', { length: 16 }),
		/**
		 * CRECI, WhatsApp e CPF, copiados do convite no aceite (task 64). Sem `CHECK` que os exija do
		 * corretor, como a decisão 15 pedia: o corretor de antes da 0051 não os tem, e quem vira
		 * corretor pela troca de papel (`EditarPermissoes`) também não. Um `CHECK` recusaria
		 * qualquer `UPDATE` na linha deles, até o de desativar.
		 *
		 * O WhatsApp é de todo papel desde a task 92 (reunião de 08/10): informado no aceite do convite
		 * ou no perfil. Anulável pelo mesmo motivo — quem entrou antes não o tem.
		 */
		...colunasDosDadosDoCorretor(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('usuario_papel_idx').on(table.papel),
		...checksDosDadosDoCorretor('usuario', table, { whatsappDeTodos: true }),
		check(
			'usuario_distribuicao_pausada',
			sql`(${table.distribuicaoPausadaAte} is null) = (${table.distribuicaoPausadaPor} is null) and (${table.distribuicaoPausadaPor} is null or ${table.distribuicaoPausadaPor} in ('CORRETOR', 'GERENTE', 'AUTOMATICA'))`,
		),
	],
).enableRLS()
