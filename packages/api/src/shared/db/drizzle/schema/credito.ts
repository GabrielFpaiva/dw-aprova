import { sql } from 'drizzle-orm'
import {
	boolean,
	check,
	index,
	integer,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * Cada consulta de crédito (spec `2026-09-22-consulta-de-credito-design.md`).
 *
 * Sem `cliente_id` de propósito: a consulta é de um CPF, e nasce antes do cliente no cadastro do
 * Hub, para a chamada de rede ficar fora da transação do cadastro. Quem precisa do cliente o acha
 * pelo CPF, que é único em `cliente`.
 *
 * O índice `(cpf, valida_ate)` é a busca da janela de reuso. `FALHOU` é a fila da reconsulta, e
 * existe no máximo uma por CPF — quem consulta de novo atualiza a pendente (`ConsultarCredito`, que
 * serializa por CPF com `travarCpf`). O índice único parcial é a última linha de defesa disso, e
 * serve também à busca da rotina de reconsulta, que só olha `FALHOU`.
 *
 * Os CHECKs repetem o que `ConsultaSerasa.restore` recusa: `FALHOU` não tem janela e só ela tem
 * `erro`, e `consentimento` é `true` ou nulo. Não há "FALHOU exige erro": o código da falha é
 * diagnóstico, e faltar não torna a linha incoerente.
 *
 * Retenção: fica enquanto a jornada viver. A cópia dos dados do titular (LGPD, entrega 2) já as
 * inclui — data, desfecho e quem pediu, pelo CPF do cliente, nunca o `erro`. A eliminação (entrega
 * 3) ainda não existe; quando existir, não pode trocar o CPF por um valor de mentira: o CHECK de
 * dígitos e o `restore` o recusam, e a coluna é `not null` — a linha é apagada ou anulada inteira.
 */
export const consultaSerasa = pgTable(
	'consulta_serasa',
	{
		id: uuid('id').primaryKey(),
		cpf: varchar('cpf', { length: 11 }).notNull(),
		resultado: varchar('resultado', { length: 16 }).notNull(),
		consultadaEm: timestamp('consultada_em', { withTimezone: true }).notNull(),
		validaAte: timestamp('valida_ate', { withTimezone: true }).notNull(),
		autorId: uuid('autor_id').references(() => usuario.id),
		consentimento: boolean('consentimento'),
		tentativas: integer('tentativas').notNull().default(1),
		erro: text('erro'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('consulta_serasa_cpf_valida_ate_idx').on(table.cpf, table.validaAte),
		check('consulta_serasa_resultado', sql`${table.resultado} in ('LIBERADO', 'BLOQUEADO', 'FALHOU')`),
		check('consulta_serasa_tentativas_positivas', sql`${table.tentativas} >= 1`),
		check('consulta_serasa_cpf_so_digitos', sql`${table.cpf} ~ '^[0-9]{11}$'`),
		uniqueIndex('consulta_serasa_uma_pendente_por_cpf')
			.on(table.cpf)
			.where(sql`${table.resultado} = 'FALHOU'`),
		check('consulta_serasa_janela_nao_negativa', sql`${table.validaAte} >= ${table.consultadaEm}`),
		check('consulta_serasa_erro_so_em_falha', sql`${table.resultado} = 'FALHOU' or ${table.erro} is null`),
		check(
			'consulta_serasa_consentimento_true_ou_nulo',
			sql`${table.consentimento} is null or ${table.consentimento}`,
		),
	],
).enableRLS()
