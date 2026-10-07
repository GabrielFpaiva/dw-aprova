import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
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
