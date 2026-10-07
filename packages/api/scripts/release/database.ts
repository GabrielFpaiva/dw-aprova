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
	private lockTimeoutMs: number
	private statementTimeoutMs: number

	constructor(
		connectionString: string,
		private migrationsFolder: string,
		options: { lockTimeoutMs?: number; statementTimeoutMs?: number } = {},
	) {
		this.pool = new Pool({ connectionString, max: 1 })
		this.lockTimeoutMs = Math.max(1, Math.trunc(options.lockTimeoutMs ?? 10_000))
		this.statementTimeoutMs = Math.max(1, Math.trunc(options.statementTimeoutMs ?? 120_000))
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

	/** O que o drizzle gravou para cada migration aplicada: `created_at` (o `when` do journal) e o sha256 do SQL. */
	async appliedHashes(): Promise<{ createdAt: number; hash: string }[]> {
		const exists = await this.pool.query<{ table_name: string | null }>(
			"select to_regclass('drizzle.__drizzle_migrations') as table_name",
		)
		if (!exists.rows[0]?.table_name) return []
		const { rows } = await this.pool.query<{ created_at: string; hash: string }>(
			'select created_at::text as created_at, hash from drizzle.__drizzle_migrations order by created_at',
		)
		return rows.map(row => ({ createdAt: Number(row.created_at), hash: row.hash }))
	}

	async apply(): Promise<void> {
		// `ALTER TABLE` pede lock exclusivo: se uma consulta longa segura a tabela, esperar sem limite enfileira
		// toda a API atrás da migration. Com `lock_timeout`, a transação aborta limpa e o release para sem fazer deploy.
		const client = await this.pool.connect()
		try {
			await client.query(`set lock_timeout = ${this.lockTimeoutMs}`)
			// O lock já conseguido também não pode durar para sempre (um CREATE INDEX num tabelão enfileira as escritas).
			await client.query(`set statement_timeout = ${this.statementTimeoutMs}`)
			await migrate(drizzle(client), { migrationsFolder: this.migrationsFolder })
		} finally {
			client.release()
		}
	}

	async close(): Promise<void> {
		await this.pool.end()
	}
}
