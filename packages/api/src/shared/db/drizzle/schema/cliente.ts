import { sql } from 'drizzle-orm'
import {
	boolean,
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	timestamp,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * A pessoa, do CPF em diante. É a mesma linha desde a primeira tela do app até virar
 * cliente com conta — não existe migração de "lead" para "cliente".
 *
 * `cpf` é unique porque é a identidade da pessoa no sistema, e é o que `IdentificarCliente`
 * usa para decidir entre achar e criar.
 *
 * `corretor_id` é anulável: o link com código atribui na hora, e o link sem código depende
 * da distribuição padrão, que é de outra task. Cliente sem corretor é estado legítimo e a
 * lista do administrador precisa mostrá-lo.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase, como em `usuario` e
 * `jornada`. O acesso é sempre pela API, com a service role.
 */
export const origemCliente = pgEnum('origem_cliente', ['APP', 'HUB'])

/** `TipoRenda` de `@cliente/enums` (spec 2026-09-28-documentos-em-duas-levas). */
export const tipoRenda = pgEnum('tipo_renda', ['FORMAL', 'INFORMAL', 'FORMAL_E_INFORMAL'])

/** `EstadoCivil` de `@cliente/enums` (task 57): declarado no cadastro, no lugar da certidão. */
export const estadoCivil = pgEnum('estado_civil', [
	'SOLTEIRO',
	'CASADO',
	'UNIAO_ESTAVEL',
	'DIVORCIADO',
	'VIUVO',
])

export const cliente = pgTable(
	'cliente',
	{
		id: uuid('id').primaryKey(),
		cpf: varchar('cpf', { length: 11 }).notNull().unique(),
		nome: varchar('nome', { length: 120 }),
		email: varchar('email', { length: 160 }),
		telefone: varchar('telefone', { length: 20 }),
		/** Texto livre. Nenhum fluxo coleta endereço: só a correção a pedido do titular preenche (P.O., 5.1). */
		endereco: varchar('endereco', { length: 300 }),
		corretorId: uuid('corretor_id').references(() => usuario.id),
		/**
		 * Por onde o cliente entrou: `APP` (o CPF digitado na primeira tela) ou `HUB` (o cadastro
		 * manual da A14). Cliente do Hub nasce sem jornada (ganha uma na primeira entrada no app, pela
		 * verificação do código: task 29, frente 3), e o lead dele é o acompanhamento no funil comercial,
		 * não a recuperação de um bloqueio — ver `AbrirLead` e `LiberarContinuacao`.
		 */
		origem: origemCliente('origem').notNull().default('APP'),
		/**
		 * A renda declarada, nula até o corretor (A14 ou `DeclararRenda`) ou o app informar. A checklist
		 * de documentos depende dela. Valor em centavos, opcional; sem tipo não há valor.
		 */
		rendaTipo: tipoRenda('renda_tipo'),
		rendaValorCentavos: integer('renda_valor_centavos'),
		/** Nulo para quem não declarou: todo cliente de antes da task 57 e o do app, que não pergunta. */
		estadoCivil: estadoCivil('estado_civil'),
		/**
		 * "É o seu primeiro imóvel?" (task 84, reunião de 08/10): obrigatório no cadastro do Hub, só registra.
		 * Nulo para quem não respondeu: todo cliente de antes da task 84, o da captura e o do app.
		 */
		primeiroImovel: boolean('primeiro_imovel'),
		/**
		 * O último aceite dos termos do app, copiado do desafio na verificação (task 29, frente 3). Nulo para quem
		 * nunca entrou no app.
		 */
		termosVersao: varchar('termos_versao', { length: 16 }),
		termosAceitosEm: timestamp('termos_aceitos_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('cliente_corretor_id_idx').on(table.corretorId),
		check(
			'cliente_renda_check',
			sql`${table.rendaValorCentavos} is null or (${table.rendaTipo} is not null and ${table.rendaValorCentavos} > 0)`,
		),
	],
).enableRLS()
