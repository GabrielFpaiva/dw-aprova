import { sql } from 'drizzle-orm'
import { check, index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { empreendimento, unidade } from './estoque'
import { interesse } from './interesse'
import { usuario } from './usuario'

export const estadoVisita = pgEnum('estado_visita', ['AGENDADA', 'REALIZADA', 'NAO_COMPARECEU', 'CANCELADA'])

export const tipoLembrete = pgEnum('tipo_lembrete', [
	'CONFIRMACAO',
	'LEMBRETE_24H',
	'LEMBRETE_2H',
	'AVISO_ALTERACAO',
	'AVISO_CANCELAMENTO',
])

export const estadoLembrete = pgEnum('estado_lembrete', ['PENDENTE', 'CANCELADO', 'ENVIADO', 'ENVIANDO'])

/**
 * A visita ao imóvel, marcada de dentro do atendimento do interesse.
 *
 * `interesse_id` é obrigatório: não existe visita sem interesse a que ela responda, e a
 * tela 26 abre de dentro da 25. Cliente, unidade e corretor são copiados do interesse no
 * nascimento pelo mesmo motivo que `interesse.corretor_id` é copiado — redistribuir a
 * carteira não reescreve quem atendeu.
 *
 * O índice único é **parcial**, sobre a única viva. Sem o `where`, quem cancelou uma visita
 * nunca mais poderia remarcar, e a cancelada precisa continuar na tabela: é o histórico de
 * atendimento do corretor.
 */
export const visita = pgTable(
	'visita',
	{
		id: uuid('id').primaryKey(),
		interesseId: uuid('interesse_id')
			.notNull()
			.references(() => interesse.id),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		/** Copiado do interesse, como a unidade era (task 93: a visita nova não tem unidade). */
		empreendimentoId: uuid('empreendimento_id')
			.notNull()
			.references(() => empreendimento.id)
			/**
			 * Sem empreendimento na escrita, vai nulo e o gatilho `empreendimento_pela_unidade` (0064) o deriva da
			 * unidade: é a escrita do que tem unidade (a API de antes, os testes que semeiam unidade). Sem os dois,
			 * o NOT NULL recusa.
			 */
			.$defaultFn(() => null as unknown as string),
		unidadeId: uuid('unidade_id').references(() => unidade.id),
		corretorId: uuid('corretor_id').references(() => usuario.id),
		estado: estadoVisita('estado').notNull().default('AGENDADA'),
		inicioEm: timestamp('inicio_em', { withTimezone: true }).notNull(),
		fimEm: timestamp('fim_em', { withTimezone: true }).notNull(),
		local: text('local').notNull(),
		observacao: text('observacao'),
		encerradaEm: timestamp('encerrada_em', { withTimezone: true }),
		motivoEncerramento: text('motivo_encerramento'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('visita_interesse_viva_unica').on(table.interesseId).where(sql`${table.estado} = 'AGENDADA'`),
		index('visita_cliente_idx').on(table.clienteId),
		index('visita_corretor_inicio_idx').on(table.corretorId, table.inicioEm),
	],
).enableRLS()

/**
 * Append-only: uma linha por remarcação. Reagendar move a própria visita — três linhas na
 * `visita` para a mesma visita remarcada duas vezes mentiria sobre quantas vezes o cliente
 * foi ao imóvel, e a tela 22 mostra uma visita por linha.
 */
export const visitaHistorico = pgTable(
	'visita_historico',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		visitaId: uuid('visita_id')
			.notNull()
			.references(() => visita.id),
		inicioAnterior: timestamp('inicio_anterior', { withTimezone: true }).notNull(),
		fimAnterior: timestamp('fim_anterior', { withTimezone: true }).notNull(),
		inicioNovo: timestamp('inicio_novo', { withTimezone: true }).notNull(),
		fimNovo: timestamp('fim_novo', { withTimezone: true }).notNull(),
		motivo: text('motivo'),
		remarcadoPor: uuid('remarcado_por').references(() => usuario.id),
		remarcadoEm: timestamp('remarcado_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('visita_historico_visita_idx').on(table.visitaId)],
).enableRLS()

/**
 * A fila de avisos devidos. **Não é append-only** — é a única tabela deste agregado que não
 * é. Reagendar precisa matar o lembrete que aponta para a data velha, e um INSERT de
 * compensação deixaria duas linhas contraditórias para o consumidor resolver.
 *
 * `ENVIADO` e `enviado_em` nasceram com o consumidor (task de lembretes de visita). A versão
 * original desta tabela não os tinha, de propósito: quem escreveu a fila não era quem enviava, e
 * o vocabulário de quem envia é de quem envia. Agora é.
 *
 * O consumidor toma a linha como `ENVIANDO` **antes** de chamar o transporte, e só então grava
 * `ENVIADO`. Push não tem desfazer: marcar depois deixaria duas execuções sobrepostas mandarem a
 * mesma mensagem, e marcar antes como `ENVIADO` perderia o aviso se o processo caísse antes de
 * enviar. O `reivindicado_em` é o prazo que permite retomar o que ficou pelo caminho.
 */
export const visitaLembrete = pgTable(
	'visita_lembrete',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		visitaId: uuid('visita_id')
			.notNull()
			.references(() => visita.id),
		tipo: tipoLembrete('tipo').notNull(),
		enviarEm: timestamp('enviar_em', { withTimezone: true }).notNull(),
		estado: estadoLembrete('estado').notNull().default('PENDENTE'),
		enviadoEm: timestamp('enviado_em', { withTimezone: true }),
		/**
		 * Quando esta linha foi tomada por uma execução. É o prazo: passado ele sem virar
		 * `ENVIADO`, a rodada seguinte entende que quem tomou morreu no meio e pode retomar.
		 */
		reivindicadoEm: timestamp('reivindicado_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('visita_lembrete_fila_idx').on(table.estado, table.enviarEm),
		check(
			'visita_lembrete_enviado_em',
			/**
			 * `::text` não é enfeite. Comparar direto com o rótulo faria o Postgres recusar a
			 * migration com `check_safe_enum_use`: `ENVIADO` nasce nesta mesma migration, e o
			 * Drizzle sobe todas as pendentes numa transação só — separar em dois arquivos não
			 * adianta. Com o cast não há uso inseguro, e a garantia é a mesma.
			 */
			sql`(${table.estado}::text = 'ENVIADO') = (${table.enviadoEm} is not null)`,
		),
	],
).enableRLS()
