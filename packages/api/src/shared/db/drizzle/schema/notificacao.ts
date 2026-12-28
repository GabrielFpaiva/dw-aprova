import { sql } from 'drizzle-orm'
import { index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { eventoAuditoria } from './auditoria'
import { usuario } from './usuario'

/**
 * Os alertas da central (`G02`). Todos têm chave na `G04` menos `AVISO_LGPD`, que é obrigatório.
 * `CONSULTA_DE_CREDITO` nasce do resultado da consulta de crédito e é desligável como os outros.
 * `DESISTENCIA_AVISADA` e `NEGOCIACAO_CANCELADA` nascem da condução direta (fase 1A), também
 * desligáveis: o aviso de desistência aos administradores e o cancelamento ao correspondente.
 */
export const tipoNotificacao = pgEnum('tipo_notificacao', [
	'DOCUMENTO_PARA_REVISAR',
	'PENDENCIA_DO_CORRESPONDENTE',
	'INTERESSE_NOVO',
	'SOLICITACAO_ADMINISTRATIVA',
	'RETORNO_DA_CAIXA',
	'PROCESSO_PARADO',
	'CLIENTE_SEM_CONTATO',
	'DESISTENCIA_AVISADA',
	'NEGOCIACAO_CANCELADA',
	/**
	 * Obrigatório, fora da `G04`: cumpre obrigação da LGPD e fica registrado, então a preferência não
	 * desliga o e-mail. Nasce da correção de dados a pedido do titular (`corrigir_dados_do_titular`).
	 */
	'AVISO_LGPD',
	'CONSULTA_DE_CREDITO',
	/**
	 * Processo novo atribuído ao correspondente (fase 1D): a sinalização "documentação anexada" do
	 * corretor. É o interruptor que sobrevive na C06, e desligável como os outros.
	 */
	'PROCESSO_ATRIBUIDO',
	/**
	 * A simulação do processo ficou pronta: o corretor da negociação é avisado de cada uma registrada
	 * (spec `2026-09-24-simulacao-pdf-caixa-design.md`, decisão 10). Desligável como os outros.
	 */
	'SIMULACAO_PRONTA',
	/**
	 * O Gerente enviou um lead ao corretor, que tem 5 minutos para aceitar (task 63). Desligável como os
	 * outros.
	 */
	'LEAD_ENVIADO',
	/**
	 * O follow-up mensal do dia (task 71): a rotina das 8 h avisa o corretor do follow-up que venceu.
	 * Desligável como os outros; no resumo diário, sai no mesmo resumo da rotina que o detectou.
	 */
	'FOLLOW_UP',
	/**
	 * O correspondente liberou o formulário para o cliente assinar (task 03, marco 2): o corretor baixa
	 * e imprime. Desligável como os outros.
	 */
	'FORMULARIO_LIBERADO',
	/**
	 * O Gerente passou a carteira de outro corretor para este (task 98, redistribuição pela linha da D03). O
	 * correspondente que recebe processos é avisado pelo `PROCESSO_ATRIBUIDO`. Desligável como os outros.
	 */
	'CARTEIRA_RECEBIDA',
	/**
	 * A gerente fez algo que era do corretor ou do correspondente do caso (pedido da Jhulyenne, 21/12): uma ação no
	 * lugar deles, ou o "Avançar para…"/"Voltar para…" de uma etapa. Os dois são avisados sempre (decisão do Cauet).
	 * Desligável como os outros.
	 */
	'ACAO_DA_GERENTE',
	/**
	 * A distribuição automática (08/12/2026): o corretor que aceitou o lead e não registrou o primeiro contato no prazo é
	 * cobrado, e com o prazo maior a gerente é avisada. Sai na hora (`TIPOS_SO_NA_HORA`).
	 */
	'LEAD_SEM_CONTATO',
	/** A distribuição automática tentou os corretores e ninguém aceitou: o lead volta à gerente. Sai na hora. */
	'LEAD_DEVOLVIDO',
	/**
	 * A distribuição automática tirou o corretor da fila por envios seguidos sem resposta (plano de 21/12): ele volta
	 * com um toque, ou sozinho na abertura seguinte. Sai na hora.
	 */
	'DISTRIBUICAO_PAUSADA',
	/** A Duda passou uma conversa do Direct para a equipe (task 130.5): às gerentes. Sai na hora. */
	'CONVERSA_PARA_A_EQUIPE',
])

/**
 * O e-mail de cada notificação, decidido quando ela nasce:
 * `DESLIGADO` (a preferência tirou o tipo), `AGUARDANDO_RESUMO` (vai no resumo das 8 h, parte 3),
 * `PENDENTE` → `ENVIADO` ou `FALHOU` (o despacho depois do commit).
 */
export const estadoEmailNotificacao = pgEnum('estado_email_notificacao', [
	'DESLIGADO',
	'PENDENTE',
	'AGUARDANDO_RESUMO',
	'ENVIADO',
	'FALHOU',
])

export const frequenciaEmail = pgEnum('frequencia_email', ['NA_HORA', 'RESUMO_DIARIO'])

/**
 * A central de notificações do Hub (`G02`), uma linha por destinatário por evento.
 *
 * Nasce do evento de auditoria, na transação da ação — spec `2026-09-21-notificacoes-design.md`.
 * Por isso a FK para `evento_auditoria` é segura: o evento nunca é apagado.
 *
 * Título e descrição são guardados prontos, como o nome do autor no evento: a notificação conta
 * o que era verdade quando nasceu. **Não** é append-only: `lida_em` e `email` mudam.
 *
 * A linha também é a fila do e-mail (outbox): o despacho relê as `PENDENTE` depois do commit,
 * e o que falhar ou esperar o resumo fica aqui para a rotina da parte 3.
 */
export const notificacao = pgTable(
	'notificacao',
	{
		id: uuid('id').primaryKey(),
		destinatarioId: uuid('destinatario_id')
			.notNull()
			.references(() => usuario.id, { onDelete: 'cascade' }),
		tipo: tipoNotificacao('tipo').notNull(),
		titulo: text('titulo').notNull(),
		descricao: text('descricao').notNull(),
		entidade: text('entidade').notNull(),
		entidadeId: uuid('entidade_id').notNull(),
		clienteId: uuid('cliente_id'),
		eventoAuditoriaId: uuid('evento_auditoria_id')
			.notNull()
			.references(() => eventoAuditoria.id),
		lidaEm: timestamp('lida_em', { withTimezone: true }),
		email: estadoEmailNotificacao('email').notNull(),
		emailTentadoEm: timestamp('email_tentado_em', { withTimezone: true }),
		/** Quantas vezes o e-mail foi tentado; o reenvio da rotina para em 3. */
		emailTentativas: integer('email_tentativas').notNull().default(0),
		criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
	},
	t => [
		uniqueIndex('notificacao_evento_destinatario_unico').on(t.eventoAuditoriaId, t.destinatarioId),
		index('notificacao_destinatario_idx').on(t.destinatarioId, t.criadaEm),
		index('notificacao_nao_lidas_idx').on(t.destinatarioId).where(sql`${t.lidaEm} is null`),
		index('notificacao_email_a_enviar_idx')
			.on(t.email)
			.where(sql`${t.email} in ('PENDENTE', 'AGUARDANDO_RESUMO', 'FALHOU')`),
	],
).enableRLS()

/**
 * O que a `G04` salva. Sem linha, vale o padrão: todos os e-mails, na hora.
 *
 * `tipos_sem_email` é lista de exclusão de propósito: um tipo novo nasce ligado para todo mundo,
 * em vez de ficar mudo até cada pessoa abrir a tela.
 */
export const preferenciaNotificacao = pgTable('preferencia_notificacao', {
	usuarioId: uuid('usuario_id')
		.primaryKey()
		.references(() => usuario.id, { onDelete: 'cascade' }),
	tiposSemEmail: tipoNotificacao('tipos_sem_email').array().notNull().default(sql`'{}'`),
	frequencia: frequenciaEmail('frequencia').notNull().default('NA_HORA'),
	atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()
