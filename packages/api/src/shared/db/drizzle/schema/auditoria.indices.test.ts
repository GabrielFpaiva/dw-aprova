import { describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'

/**
 * O plano de uma consulta com a varredura sequencial desligada: com a tabela pequena do teste o
 * Postgres preferiria varrer, e o que se quer provar é que o índice atende a forma da consulta.
 */
async function planoSemVarredura(consulta: ReturnType<typeof sql>): Promise<string> {
	return db.transaction(async tx => {
		await tx.execute(sql`set local enable_seqscan = off`)
		const { rows } = await tx.execute<{ 'QUERY PLAN': string }>(sql`explain ${consulta}`)
		return rows.map(l => l['QUERY PLAN']).join('\n')
	})
}

// Task 32 (decisão 5 da supertask de 29/09): a trilha de uma entidade varria a tabela inteira.
describe('índices de evento_auditoria', () => {
	it('tem o índice da trilha por entidade', async () => {
		const { rows } = await db.execute<{ indexdef: string }>(
			sql`select indexdef from pg_indexes where tablename = 'evento_auditoria' and indexname = 'evento_auditoria_entidade_idx'`,
		)
		expect(rows[0]?.indexdef).toContain('(entidade, entidade_id, em)')
	})

	it('a trilha do processo da C02 (etapasDoProcesso) é lida pelo índice, já na ordem de `em`', async () => {
		// a forma exata de `etapasDoProcesso`; o `id` só desempata `em` igual (Incremental Sort)
		const plano = await planoSemVarredura(
			sql`select * from evento_auditoria where entidade = 'processo_caixa' and entidade_id = ${randomUUID()} order by em desc, id desc`,
		)
		expect(plano).toContain('Index Scan Backward using evento_auditoria_entidade_idx')
		expect(plano).toContain('Presorted Key: em')
	})

	it('o primeiro evento depois de um instante (a saída da C06) sai só do índice', async () => {
		const plano = await planoSemVarredura(
			sql`select min(em) from evento_auditoria where entidade = 'processo_caixa' and entidade_id = ${randomUUID()} and em > now()`,
		)
		expect(plano).toContain('Index Only Scan using evento_auditoria_entidade_idx')
	})
})
