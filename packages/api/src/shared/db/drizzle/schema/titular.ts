import { sql } from 'drizzle-orm'
import { bigint, check, index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { usuario } from './usuario'

export const tipoPedidoTitular = pgEnum('tipo_pedido_titular', [
	'COPIA',
	'CORRECAO',
	'ELIMINACAO',
	'COMPARTILHAMENTO',
])

export const estadoPedidoTitular = pgEnum('estado_pedido_titular', [
	'RECEBIDO',
	'IDENTIDADE_CONFIRMADA',
	'EM_ANALISE',
	'AGUARDANDO_TITULAR',
	'RESPONDIDO',
	'RECUSADO',
])

/** Por onde o pedido chegou. Só a DW registra — não há formulário público (P.O., 1.1). */
export const canalPedidoTitular = pgEnum('canal_pedido_titular', ['WHATSAPP', 'EMAIL', 'TELEFONE'])

/** Como a identidade foi conferida. Não se guarda cópia do documento (P.O., 1.3). */
export const meioConfirmacaoTitular = pgEnum('meio_confirmacao_titular', [
	'CONTATO_CADASTRADO',
	'DOCUMENTO_CONFERIDO',
])

/**
 * Os quatro motivos da pergunta 6.2 e um quinto nosso: `IDENTIDADE_NAO_CONFIRMADA` encerra o pedido
 * de quem some sem provar quem é, que de outro jeito ficaria pausado para sempre.
 */
export const motivoRecusaTitular = pgEnum('motivo_recusa_titular', [
	'NEGOCIACAO_EM_ANDAMENTO',
	'PROCESSO_NA_CAIXA',
	'CONTRATO_COM_GUARDA',
	'OBRIGACAO_LEGAL',
	'IDENTIDADE_NAO_CONFIRMADA',
])

/** O e-mail da resposta. `SEM_EMAIL`: o titular não tem e-mail, e a resposta saiu por outro canal. */
export const envioRespostaTitular = pgEnum('envio_resposta_titular', [
	'PENDENTE',
	'ENVIADO',
	'FALHOU',
	'SEM_EMAIL',
])

export const canalRespostaTitular = pgEnum('canal_resposta_titular', ['WHATSAPP', 'TELEFONE', 'PRESENCIAL'])

export const tipoEventoPedidoTitular = pgEnum('tipo_evento_pedido_titular', [
	'RECEBIDO',
	'IDENTIDADE_CONFIRMADA',
	'ANALISE_INICIADA',
	'PAUSADO',
	'RETOMADO',
	'COMENTARIO',
	'DADOS_CORRIGIDOS',
	'AVISO_ENVIADO',
	'RESPONDIDO',
	'RECUSADO',
	'RESPOSTA_REENVIADA',
])

/**
 * O pedido do titular: cópia, correção, eliminação ou "com quem compartilhamos" — spec
 * `2026-09-23-pedidos-do-titular-design.md`.
 *
 * `vence_em` é gravado, e não calculado na leitura, para a fila ordenar por índice: nasce
 * `recebido_em + 15 dias` e cada retomada soma o tempo em que o pedido ficou pausado.
 *
 * Os CHECKs repetem as regras da entidade `PedidoDoTitular`: o pedido é a prova de que a DW
 * respondeu no prazo, e essa prova não pode depender de o código estar certo.
 */
export const pedidoTitular = pgTable(
	'pedido_titular',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		tipo: tipoPedidoTitular('tipo').notNull(),
		estado: estadoPedidoTitular('estado').notNull(),
		canal: canalPedidoTitular('canal').notNull(),
		descricao: text('descricao').notNull(),
		recebidoEm: timestamp('recebido_em', { withTimezone: true }).notNull(),
		venceEm: timestamp('vence_em', { withTimezone: true }).notNull(),
		meioConfirmacao: meioConfirmacaoTitular('meio_confirmacao'),
		pausadoEm: timestamp('pausado_em', { withTimezone: true }),
		estadoAntesDaPausa: estadoPedidoTitular('estado_antes_da_pausa'),
		motivoRecusa: motivoRecusaTitular('motivo_recusa'),
		respostaEmail: envioRespostaTitular('resposta_email'),
		respostaCanal: canalRespostaTitular('resposta_canal'),
		registradoPor: uuid('registrado_por')
			.notNull()
			.references(() => usuario.id),
		encerradoEm: timestamp('encerrado_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	t => [
		index('pedido_titular_fila_idx').on(t.estado, t.venceEm),
		index('pedido_titular_cliente_idx').on(t.clienteId),
		check(
			'pedido_titular_pausa_coerente',
			sql`(${t.estado} = 'AGUARDANDO_TITULAR') = (${t.pausadoEm} is not null and ${t.estadoAntesDaPausa} is not null)`,
		),
		check(
			'pedido_titular_pausa_de_estado_aberto',
			sql`${t.estadoAntesDaPausa} is null or ${t.estadoAntesDaPausa} in ('RECEBIDO', 'IDENTIDADE_CONFIRMADA', 'EM_ANALISE')`,
		),
		check(
			'pedido_titular_recusa_tem_motivo',
			sql`(${t.estado} = 'RECUSADO') = (${t.motivoRecusa} is not null)`,
		),
		check(
			'pedido_titular_encerramento_coerente',
			sql`(${t.estado} in ('RESPONDIDO', 'RECUSADO')) = (${t.encerradoEm} is not null and ${t.respostaEmail} is not null)`,
		),
		check(
			'pedido_titular_canal_sem_email',
			sql`(${t.respostaEmail} is not distinct from 'SEM_EMAIL') = (${t.respostaCanal} is not null)`,
		),
		check(
			'pedido_titular_identidade_confirmada',
			sql`${t.meioConfirmacao} is not null or ${t.estado} = 'RECEBIDO' or (${t.estado} = 'AGUARDANDO_TITULAR' and ${t.estadoAntesDaPausa} is not distinct from 'RECEBIDO') or ${t.motivoRecusa} is not distinct from 'IDENTIDADE_NAO_CONFIRMADA'`,
		),
	],
).enableRLS()

/**
 * O histórico do atendimento (P.O., 8.1), inclusive os comentários internos. A resposta enviada
 * ao titular é o `texto` do evento `RESPONDIDO` ou `RECUSADO`.
 *
 * Tabela própria, e não a `evento_auditoria`: comentário e resposta carregam dado pessoal, e a
 * auditoria não aceita dado sensível. `DADOS_CORRIGIDOS` guarda só os **nomes** dos campos — o
 * valor antigo numa tabela imutável seria dado pessoal que ninguém consegue apagar depois.
 *
 * Append-only pelo trigger `evento_pedido_titular_append_only`, na migration, como
 * `evento_documento`.
 */
export const eventoPedidoTitular = pgTable(
	'evento_pedido_titular',
	{
		id: uuid('id').primaryKey(),
		pedidoId: uuid('pedido_id')
			.notNull()
			.references(() => pedidoTitular.id),
		tipo: tipoEventoPedidoTitular('tipo').notNull(),
		autorId: uuid('autor_id')
			.notNull()
			.references(() => usuario.id),
		texto: text('texto'),
		dados: jsonb('dados').$type<Record<string, unknown>>().notNull().default({}),
		em: timestamp('em', { withTimezone: true }).notNull().defaultNow(),
		/** Desempata eventos do mesmo instante — a correção e o aviso nascem na mesma ação. */
		ordem: bigint('ordem', { mode: 'number' }).generatedAlwaysAsIdentity(),
	},
	t => [index('evento_pedido_titular_pedido_idx').on(t.pedidoId, t.em, t.ordem)],
).enableRLS()
