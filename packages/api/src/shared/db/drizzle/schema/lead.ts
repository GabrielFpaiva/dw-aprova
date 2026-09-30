import { sql } from 'drizzle-orm'
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { usuario } from './usuario'

/**
 * A porta de entrada de todo cliente, com a origem comercial gravada (task 60, decisão 4 da supertask
 * de 29/09). Até a task 60 era só o acompanhamento comercial de um bloqueio de crédito; a linha antiga
 * continua valendo, com a origem nula.
 *
 * Nasce no app (CPF novo), no Hub (cadastro manual e "Novo lead") e na página de captura. A da captura
 * vem antes do CPF: `cliente_id` nulo, com `nome` e `telefone` (o WhatsApp) — o CHECK
 * `lead_tem_contato` exige um dos dois. Os outros têm cliente, e o contato mora nele.
 *
 * `cliente_id` é unique: um lead por pessoa. Nulo não conflita, e para a captura a unicidade é pelo
 * telefone (`lead_captura_telefone_unq`): a mesma pessoa que manda o formulário duas vezes não vira
 * dois leads na fila.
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
		/**
		 * O resto da origem comercial (task 60): a campanha (`utm_campaign`), o anúncio (`utm_content`), a
		 * URL inteira com a UTM e o corretor do link ou de quem cadastrou. Gravados no nascimento e nunca
		 * mais: redistribuir muda o responsável (`cliente.corretor_id`), não o de origem.
		 */
		campanha: varchar('campanha', { length: 120 }),
		anuncio: varchar('anuncio', { length: 120 }),
		link: varchar('link', { length: 2000 }),
		corretorOrigemId: uuid('corretor_origem_id').references(() => usuario.id),
		/** O contato de quem chegou pela captura, antes do CPF. Só dígitos, como `cliente.telefone`. */
		nome: varchar('nome', { length: 120 }),
		telefone: varchar('telefone', { length: 20 }),
		/**
		 * O responsável pelo lead da captura (task 63): o corretor que aceitou o envio. Só existe enquanto o
		 * lead não tem cliente (`CHECK lead_responsavel_so_na_captura`); com cliente, o responsável é o
		 * `cliente.corretor_id` (decisão 4), e quem vincular os dois move este para lá.
		 */
		responsavelId: uuid('responsavel_id').references(() => usuario.id),
		/**
		 * A triagem do lead (task 62, decisão 5 da supertask de 29/09): o que o Gerente, ou o correspondente
		 * a quem ele a delegou, apurou do nome da pessoa. Não é análise de crédito. A lista é o enum
		 * `TriagemDoLead`, repetida no CHECK; `OUTRO` exige a descrição. Quem triou e quando ficam na linha
		 * (e no evento `triar_lead`); triar de novo sobrescreve.
		 */
		triagem: varchar('triagem', { length: 32 }),
		triagemDescricao: varchar('triagem_descricao', { length: 500 }),
		triadaPor: uuid('triada_por').references(() => usuario.id),
		triadaEm: timestamp('triada_em', { withTimezone: true }),
		/**
		 * A delegação da triagem a um correspondente: viva enquanto não nula. A triagem (de quem for) e o
		 * "Retomar" do Gerente a encerram; é o que põe o lead na lista do correspondente.
		 */
		triagemDelegadaA: uuid('triagem_delegada_a').references(() => usuario.id),
		triagemDelegadaEm: timestamp('triagem_delegada_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('lead_estado_idx').on(table.estado),
		index('lead_corretor_origem_id_idx').on(table.corretorOrigemId),
		index('lead_triagem_delegada_a_idx').on(table.triagemDelegadaA),
		uniqueIndex('lead_captura_telefone_unq').on(table.telefone).where(sql`${table.clienteId} is null`),
		check(
			'lead_recuperado_exige_rastro',
			sql`${table.estado} <> 'RECUPERADO' or (${table.motivoLiberacao} is not null and ${table.liberadoPor} is not null and ${table.liberadoEm} is not null)`,
		),
		check(
			'lead_tem_contato',
			sql`${table.clienteId} is not null or (${table.nome} is not null and ${table.telefone} is not null)`,
		),
		check(
			'lead_responsavel_so_na_captura',
			sql`${table.responsavelId} is null or ${table.clienteId} is null`,
		),
		check(
			'lead_triagem_valida',
			sql`${table.triagem} is null or ${table.triagem} in ('NOME_LIMPO', 'NOME_SUJO', 'NOME_LIMPAVEL', 'CARTA_COM_OUTRO_CORRESPONDENTE', 'OUTRO')`,
		),
		check(
			'lead_triagem_outro_exige_descricao',
			sql`${table.triagem} is distinct from 'OUTRO' or ${table.triagemDescricao} is not null`,
		),
		check(
			'lead_triagem_tem_rastro',
			sql`${table.triagem} is null or (${table.triadaPor} is not null and ${table.triadaEm} is not null)`,
		),
		check(
			'lead_delegacao_tem_data',
			sql`(${table.triagemDelegadaA} is null) = (${table.triagemDelegadaEm} is null)`,
		),
		check(
			'lead_origem_valida',
			sql`${table.origem} is null or ${table.origem} in ('INDICACAO', 'PLANTAO_LOJA', 'INSTAGRAM', 'FACEBOOK', 'WHATSAPP', 'SITE', 'OUTRO')`,
		),
	],
).enableRLS()
