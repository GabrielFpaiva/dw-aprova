import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'

/**
 * **Sem uso desde 17/11** (a identidade no celular, sem a Didit): a auditoria `registrar_identidade` guarda o
 * resultado e os scores. A tabela fica até uma limpeza à parte, porque apagá-la é migration que o release segura.
 *
 * Uma linha por sessão de verificação na Didit (task 29, frente 4). **Nenhuma imagem**: a selfie nunca passa pela
 * API, e a foto do documento vira `documento` (`RG_CPF`). `scores` guarda o status, o score e os códigos de risco de
 * cada etapa, para ajustar os limiares no console da Didit.
 *
 * `sessao_didit` é única: a Didit devolve a mesma sessão inacabada para o mesmo cliente, e a segunda abertura não
 * vira linha nova (nem conta no limite). `consentimento_versao` é a prova do aceite do rosto da 04A (R6).
 * `apagada_na_didit_em` nulo numa sessão decidida é o que a rotina diária tenta apagar de novo.
 */
export const provaDeVida = pgTable(
	'prova_de_vida',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		sessaoDidit: text('sessao_didit').notNull(),
		criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
		consentimentoVersao: varchar('consentimento_versao', { length: 16 }).notNull(),
		status: text('status'),
		resultado: text('resultado'),
		scores: jsonb('scores').$type<Record<string, unknown>>(),
		ultimoEventoId: text('ultimo_evento_id'),
		consultadaEm: timestamp('consultada_em', { withTimezone: true }),
		decididaEm: timestamp('decidida_em', { withTimezone: true }),
		apagadaNaDiditEm: timestamp('apagada_na_didit_em', { withTimezone: true }),
	},
	table => [
		uniqueIndex('prova_de_vida_sessao_unica').on(table.sessaoDidit),
		index('prova_de_vida_cliente_idx').on(table.clienteId, table.criadaEm),
	],
).enableRLS()
