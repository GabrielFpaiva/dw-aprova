import { sql } from 'drizzle-orm'
import {
	bigint,
	check,
	index,
	jsonb,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { lead } from './lead'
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

/** Por onde o pedido chegou. Só a DW registra (P.O., 1.1); `APP` é o pedido que o cliente abriu no app e a equipe acolheu. */
export const canalPedidoTitular = pgEnum('canal_pedido_titular', ['WHATSAPP', 'EMAIL', 'TELEFONE', 'APP'])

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
	/** Entrega 2 (cópia dos dados): `dados` leva só contagens, nunca conteúdo. */
	'COPIA_GERADA',
	'LINK_REENVIADO',
	/** Quem atende copiou o link para o titular sem e-mail; nunca guarda a URL. */
	'LINK_COPIADO',
	/** Gravado pela rotina diária — o único evento sem autor. */
	'COPIA_EXPIRADA',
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
 *
 * O titular é um cliente **ou** um lead da página de captura, que ainda não tem CPF nem cliente (task 75):
 * `cliente_id` ou `lead_id`, nunca os dois (CHECK `pedido_titular_um_titular`). Quando o lead da captura
 * ganha cliente (`VincularLeadAoCliente`), os pedidos dele passam ao cliente na mesma transação: o pedido
 * aponta sempre para onde os dados da pessoa estão agora.
 *
 * O lead sem cliente apagado (D-35, 12 meses sem contato ou eliminação aceita) deixa os pedidos dele sem titular, com
 * `titular_apagado_em`: o pedido é a prova de que a DW respondeu e fica. Só o pedido encerrado fica assim.
 */
export const pedidoTitular = pgTable(
	'pedido_titular',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id').references(() => cliente.id),
		/** O lead da captura sem cliente (task 75); nulo quando o titular é um cliente. */
		leadId: uuid('lead_id').references(() => lead.id),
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
		/** Quando o titular (o lead sem cliente) foi apagado (D-35). Com ela, `cliente_id` e `lead_id` ficam nulos. */
		titularApagadoEm: timestamp('titular_apagado_em', { withTimezone: true }),
		/**
		 * A cópia viva (entrega 2): as chaves no bucket de cópias, não no de documentos. Nulas quando
		 * não há cópia, ou depois que a rotina a apaga. A URL assinada nunca é gravada.
		 */
		copiaChavePdf: text('copia_chave_pdf'),
		copiaChaveZip: text('copia_chave_zip'),
		copiaGeradaEm: timestamp('copia_gerada_em', { withTimezone: true }),
		copiaExpiraEm: timestamp('copia_expira_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	t => [
		index('pedido_titular_fila_idx').on(t.estado, t.venceEm),
		index('pedido_titular_cliente_idx').on(t.clienteId),
		index('pedido_titular_lead_idx').on(t.leadId),
		check(
			'pedido_titular_um_titular',
			sql`(${t.titularApagadoEm} is null and (${t.clienteId} is null) <> (${t.leadId} is null)) or (${t.titularApagadoEm} is not null and ${t.clienteId} is null and ${t.leadId} is null and ${t.estado} in ('RESPONDIDO', 'RECUSADO'))`,
		),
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
		check(
			'pedido_titular_copia_inteira',
			sql`(${t.copiaChavePdf} is null and ${t.copiaChaveZip} is null and ${t.copiaGeradaEm} is null and ${t.copiaExpiraEm} is null) or (${t.copiaChavePdf} is not null and ${t.copiaChaveZip} is not null and ${t.copiaGeradaEm} is not null and ${t.copiaExpiraEm} is not null)`,
		),
		check('pedido_titular_copia_so_de_copia', sql`${t.copiaChavePdf} is null or ${t.tipo} = 'COPIA'`),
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
		/** Nulo só em `COPIA_EXPIRADA`, que é da rotina (CHECK `evento_pedido_titular_autor`). */
		autorId: uuid('autor_id').references(() => usuario.id),
		texto: text('texto'),
		dados: jsonb('dados').$type<Record<string, unknown>>().notNull().default({}),
		em: timestamp('em', { withTimezone: true }).notNull().defaultNow(),
		/** Desempata eventos do mesmo instante — a correção e o aviso nascem na mesma ação. */
		ordem: bigint('ordem', { mode: 'number' }).generatedAlwaysAsIdentity(),
	},
	/**
	 * `::text` não é enfeite, como no `visita_lembrete_enviado_em`: `COPIA_EXPIRADA` nasce na mesma
	 * migration, e o `drizzle-kit migrate` do deploy sobe **todas** as pendentes numa transação só.
	 * Comparar direto com o rótulo daria `55P04 unsafe use of new value` no remoto — e separar em dois
	 * arquivos, como a primeira versão fez, não adianta. Com o cast não há uso inseguro.
	 */
	t => [
		index('evento_pedido_titular_pedido_idx').on(t.pedidoId, t.em, t.ordem),
		check('evento_pedido_titular_autor', sql`${t.autorId} is not null or ${t.tipo}::text = 'COPIA_EXPIRADA'`),
	],
).enableRLS()

/**
 * O pedido de exclusão da conta que o cliente abre dentro do app (Apple 5.1.1(v)). Não é `pedido_titular`: aquele
 * exige um usuário da equipe que registrou (`registrado_por`), e o cliente não é usuário. A equipe **acolhe** este
 * pedido (`AcolherPedidoDoApp`), que cria o `pedido_titular` `ELIMINACAO` com o prazo contado de `recebido_em`, e dali
 * em diante o fluxo é o de sempre. `pedido_id` nulo: ainda não acolhido.
 *
 * O índice parcial garante um pedido por cliente à espera de acolhimento, mesmo sem a trava da linha do cliente.
 */
export const pedidoEliminacaoDoApp = pgTable(
	'pedido_eliminacao_do_app',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		recebidoEm: timestamp('recebido_em', { withTimezone: true }).notNull(),
		pedidoId: uuid('pedido_id').references(() => pedidoTitular.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	t => [
		index('pedido_eliminacao_do_app_cliente_idx').on(t.clienteId, t.recebidoEm),
		uniqueIndex('pedido_eliminacao_do_app_pedido_unico').on(t.pedidoId),
		uniqueIndex('pedido_eliminacao_do_app_um_aberto').on(t.clienteId).where(sql`${t.pedidoId} is null`),
	],
).enableRLS()
