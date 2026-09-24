import { describe, expect, it } from 'bun:test'

/**
 * O `fgts` saiu do modelo na 0035, mas a coluna fica, nula (review do PR #78). A migration roda no
 * `preDeployCommand` do Render enquanto a versão anterior da API ainda atende, e essa versão lê
 * `s.fgts::text` na C02, na A08 e na cópia do titular, e grava `fgts` ao registrar simulação.
 * Apagar a coluna aqui derrubaria essas telas durante a troca — ou de vez, se o deploy novo falhar
 * depois da migration.
 *
 * Este teste é a trava: só sai junto com a migration que apaga a coluna, num deploy posterior a este.
 */
describe('simulacao.fgts em desuso', () => {
	it('a coluna continua existindo e aceita nulo, para a versão anterior da API', async () => {
		const { db } = await import('@shared/db/drizzle')
		const { sql } = await import('drizzle-orm')
		const coluna = await db.execute(
			sql`select is_nullable, data_type from information_schema.columns
				where table_schema = current_schema() and table_name = 'simulacao' and column_name = 'fgts'`,
		)
		expect(coluna.rows).toEqual([{ is_nullable: 'YES', data_type: 'numeric' }])
	})

	it('a leitura da versão anterior (`s.fgts::text`) continua válida', async () => {
		const { db } = await import('@shared/db/drizzle')
		const { sql } = await import('drizzle-orm')
		const leitura = await db.execute(sql`select s.fgts::text from simulacao s limit 1`)
		expect(Array.isArray(leitura.rows)).toBe(true)
	})

	it('a regra de valores não cobra mais o fgts', async () => {
		const { db } = await import('@shared/db/drizzle')
		const { sql } = await import('drizzle-orm')
		const regra = await db.execute(
			sql`select pg_get_constraintdef(c.oid) as def from pg_constraint c
				join pg_class t on t.oid = c.conrelid
				join pg_namespace n on n.oid = t.relnamespace
				where t.relname = 'simulacao' and c.conname = 'simulacao_valores_check' and n.nspname = current_schema()`,
		)
		expect(regra.rows).toHaveLength(1)
		expect(String((regra.rows[0] as { def: string }).def)).not.toContain('fgts')
	})
})
