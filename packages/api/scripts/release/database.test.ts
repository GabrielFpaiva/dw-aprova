import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { erroDe } from '@test/support/erro'
import { Pool } from 'pg'
import { PostgresDatabase } from './database'
import { writeMigrations } from './testing/migrations-folder'
import { createScratchDatabase, type ScratchDatabase } from './testing/scratch-db'

// CREATE/DROP DATABASE pode passar dos 5 s padrão dos hooks quando o Postgres está ocupado.
const HOOK_TIMEOUT_MS = 30_000

const ENTRADAS = [
	{ tag: '0000_base', sql: 'CREATE TABLE "db_test_a" ("id" integer PRIMARY KEY);' },
	{ tag: '0001_extra', sql: 'ALTER TABLE "db_test_a" ADD COLUMN "b" text;' },
]

describe('PostgresDatabase (Postgres local, banco descartável)', () => {
	let scratch: ScratchDatabase
	let pasta: string
	let banco: PostgresDatabase

	beforeAll(async () => {
		scratch = await createScratchDatabase()
		pasta = mkdtempSync(join(tmpdir(), 'release-db-'))
		writeMigrations(pasta, ENTRADAS)
		banco = new PostgresDatabase(scratch.url, pasta)
	}, HOOK_TIMEOUT_MS)

	afterAll(async () => {
		await banco.close()
		await scratch.drop()
		rmSync(pasta, { recursive: true, force: true })
	}, HOOK_TIMEOUT_MS)

	it('banco virgem: zero migrations registradas, sem erro por tabela inexistente', async () => {
		expect(await banco.applied()).toEqual({ count: 0, lastCreatedAt: null })
	})

	it('apply aplica todas as pendentes e applied reflete a última', async () => {
		await banco.apply()
		const estado = await banco.applied()
		expect(estado.count).toBe(2)
		expect(estado.lastCreatedAt).toBe(1_700_000_001_000)

		const pool = new Pool({ connectionString: scratch.url })
		const colunas = await pool.query(
			"select column_name from information_schema.columns where table_name = 'db_test_a'",
		)
		await pool.end()
		expect(colunas.rows.map(r => r.column_name).sort()).toEqual(['b', 'id'])
	})

	it('apply de novo não faz nada (idempotente)', async () => {
		await banco.apply()
		expect((await banco.applied()).count).toBe(2)
	})
})

describe('PostgresDatabase: lock_timeout (a migration não trava a produção esperando lock)', () => {
	let scratch: ScratchDatabase
	let pasta: string

	beforeAll(async () => {
		scratch = await createScratchDatabase()
		pasta = mkdtempSync(join(tmpdir(), 'release-lock-'))
	}, HOOK_TIMEOUT_MS)

	afterAll(async () => {
		await scratch.drop()
		rmSync(pasta, { recursive: true, force: true })
	}, HOOK_TIMEOUT_MS)

	it('com a tabela trancada por outra sessão, apply falha rápido e não deixa nada pela metade', async () => {
		const base = { tag: '0000_base', sql: 'CREATE TABLE "lock_a" ("id" integer PRIMARY KEY);' }
		const extra = { tag: '0001_extra', sql: 'ALTER TABLE "lock_a" ADD COLUMN "b" text;' }

		writeMigrations(pasta, [base])
		const preparo = new PostgresDatabase(scratch.url, pasta)
		await preparo.apply()
		await preparo.close()

		writeMigrations(pasta, [base, extra])
		const trancador = new Pool({ connectionString: scratch.url, max: 1 })
		const conexao = await trancador.connect()
		await conexao.query('BEGIN')
		await conexao.query('LOCK TABLE "lock_a" IN ACCESS EXCLUSIVE MODE')

		const banco = new PostgresDatabase(scratch.url, pasta, { lockTimeoutMs: 300 })
		const inicio = Date.now()
		const erro = await erroDe(banco.apply())
		const causa = (erro as { cause?: { code?: string } }).cause
		expect(causa?.code ?? erro.code).toBe('55P03')
		expect(Date.now() - inicio).toBeLessThan(3_000)

		await conexao.query('ROLLBACK')
		conexao.release()
		await trancador.end()

		expect((await banco.applied()).count).toBe(1)
		await banco.apply()
		expect((await banco.applied()).count).toBe(2)
		await banco.close()
	})
})

describe('PostgresDatabase: statement_timeout e hashes', () => {
	let scratch: ScratchDatabase
	let pasta: string

	beforeAll(async () => {
		scratch = await createScratchDatabase()
		pasta = mkdtempSync(join(tmpdir(), 'release-timeout-'))
	}, HOOK_TIMEOUT_MS)

	afterAll(async () => {
		await scratch.drop()
		rmSync(pasta, { recursive: true, force: true })
	}, HOOK_TIMEOUT_MS)

	it('uma migration que passa do tempo limite aborta limpa, mesmo com o lock já conseguido', async () => {
		const base = { tag: '0000_base', sql: 'CREATE TABLE "slow_a" ("id" integer PRIMARY KEY);' }
		const lenta = { tag: '0001_lenta', sql: 'SELECT pg_sleep(3);' }
		writeMigrations(pasta, [base])
		const preparo = new PostgresDatabase(scratch.url, pasta)
		await preparo.apply()
		await preparo.close()

		writeMigrations(pasta, [base, lenta])
		const banco = new PostgresDatabase(scratch.url, pasta, { statementTimeoutMs: 300 })
		const inicio = Date.now()
		const erro = await erroDe(banco.apply())
		const causa = (erro as { cause?: { code?: string } }).cause
		expect(causa?.code ?? erro.code).toBe('57014')
		expect(Date.now() - inicio).toBeLessThan(2_500)
		expect((await banco.applied()).count).toBe(1)
		await banco.close()
	})

	it(
		'appliedHashes devolve o sha256 do arquivo SQL exatamente como o drizzle gravou',
		async () => {
			const proprio = await createScratchDatabase() // o banco do teste anterior já tem uma migration nessa data
			const pastaPropria = mkdtempSync(join(tmpdir(), 'release-hash-'))
			const sql = 'CREATE TABLE "hash_a" ("id" integer PRIMARY KEY);'
			try {
				writeMigrations(pastaPropria, [{ tag: '0000_hash', sql }])
				const banco = new PostgresDatabase(proprio.url, pastaPropria)
				expect(await banco.appliedHashes()).toEqual([])
				await banco.apply()
				const hashes = await banco.appliedHashes()
				await banco.close()
				expect(hashes).toEqual([
					{ createdAt: 1_700_000_000_000, hash: createHash('sha256').update(sql).digest('hex') },
				])
			} finally {
				await proprio.drop()
				rmSync(pastaPropria, { recursive: true, force: true })
			}
		},
		HOOK_TIMEOUT_MS,
	)
})

describe('PostgresDatabase: prazo total da transação', () => {
	let scratch: ScratchDatabase
	let pasta: string

	beforeAll(async () => {
		scratch = await createScratchDatabase()
		pasta = mkdtempSync(join(tmpdir(), 'release-total-'))
	}, HOOK_TIMEOUT_MS)

	afterAll(async () => {
		await scratch.drop()
		rmSync(pasta, { recursive: true, force: true })
	}, HOOK_TIMEOUT_MS)

	it('vários comandos curtos que somam mais que o prazo total abortam a transação inteira', async () => {
		const base = { tag: '0000_base', sql: 'CREATE TABLE "total_a" ("id" integer PRIMARY KEY);' }
		const lenta = {
			tag: '0001_varios',
			sql: 'SELECT pg_sleep(0.7);--> statement-breakpoint\nSELECT pg_sleep(0.7);--> statement-breakpoint\nSELECT pg_sleep(0.7);',
		}
		writeMigrations(pasta, [base])
		const preparo = new PostgresDatabase(scratch.url, pasta)
		await preparo.apply()
		await preparo.close()

		writeMigrations(pasta, [base, lenta])
		const banco = new PostgresDatabase(scratch.url, pasta, {
			statementTimeoutMs: 5_000,
			transactionTimeoutMs: 1_000,
		})
		const inicio = Date.now()
		await erroDe(banco.apply())
		expect(Date.now() - inicio).toBeLessThan(2_000)
		expect((await banco.applied()).count).toBe(1)
		await banco.close()
	})
})
