import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'
import type { AppliedState } from './pending'
import type { Database } from './release'

/**
 * Usa o migrator do drizzle-orm em vez do `drizzle-kit migrate`: o kit lê `.env`, e o `.env` da raiz aponta
 * para o remoto. Aqui a única entrada é a URL recebida no construtor.
 */
export class PostgresDatabase implements Database {
	private pool: Pool

	constructor(
		connectionString: string,
		private migrationsFolder: string,
	) {
		this.pool = new Pool({ connectionString, max: 1 })
	}

	async applied(): Promise<AppliedState> {
		const exists = await this.pool.query<{ table_name: string | null }>(
			"select to_regclass('drizzle.__drizzle_migrations') as table_name",
		)
		if (!exists.rows[0]?.table_name) return { count: 0, lastCreatedAt: null }

		const { rows } = await this.pool.query<{ count: number; last: string | null }>(
			'select count(*)::int as count, max(created_at)::text as last from drizzle.__drizzle_migrations',
		)
		const row = rows[0]
		return { count: row?.count ?? 0, lastCreatedAt: row?.last == null ? null : Number(row.last) }
	}

	async apply(): Promise<void> {
		await migrate(drizzle(this.pool), { migrationsFolder: this.migrationsFolder })
	}

	async close(): Promise<void> {
		await this.pool.end()
	}
}
