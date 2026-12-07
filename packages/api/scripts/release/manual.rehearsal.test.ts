import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { erroDe } from '@test/support/erro'
import { Pool } from 'pg'
import { PostgresDatabase } from './database'
import { MigrationFiles } from './files'
import { manualExitCode, manualMigrate } from './manual'
import { writeMigrations } from './testing/migrations-folder'
import { createScratchDatabase, type ScratchDatabase } from './testing/scratch-db'

const BASE = { tag: '0000_base', sql: 'CREATE TABLE "manual_a" ("id" integer PRIMARY KEY, "b" text);' }
const EXTRA = { tag: '0001_extra', sql: 'ALTER TABLE "manual_a" ADD COLUMN "c" text;' }
const SEGURA = { tag: '0002_segura', sql: 'ALTER TABLE "manual_a" ADD COLUMN "d" text;' }
const CHECK = { tag: '0002_check', sql: 'ALTER TABLE "manual_a" ADD CONSTRAINT "b_ok" CHECK ("b" <> \'\');' }

const HOOK_TIMEOUT_MS = 30_000

/**
 * A migração à mão contra o Postgres local de verdade (banco descartável), com o `PostgresDatabase` e o
 * `MigrationFiles` do release. O banco começa nas duas primeiras migrations.
 */
describe('migração à mão (Postgres local)', () => {
	let scratch: ScratchDatabase
	let pastas: string[]
	let banco: PostgresDatabase | undefined

	beforeEach(async () => {
		scratch = await createScratchDatabase()
		pastas = []
		const preparo = new PostgresDatabase(scratch.url, pasta([BASE, EXTRA]))
		await preparo.apply()
		await preparo.close()
	}, HOOK_TIMEOUT_MS)

	afterEach(async () => {
		await banco?.close()
		banco = undefined
		await scratch.drop()
		for (const p of pastas) rmSync(p, { recursive: true, force: true })
	}, HOOK_TIMEOUT_MS)

	function pasta(entradas: { tag: string; sql: string; when?: number }[]): string {
		const dir = mkdtempSync(join(tmpdir(), 'release-manual-'))
		pastas.push(dir)
		writeMigrations(dir, entradas)
		return dir
	}

	function rodar(
		entradas: { tag: string; sql: string }[],
		opcoes: { dryRun?: boolean; expect?: string; approveHold?: string } = {},
	) {
		const dir = pasta(entradas)
		banco = new PostgresDatabase(scratch.url, dir, { lockTimeoutMs: 300 })
		return manualMigrate(
			{ database: banco, files: new MigrationFiles(dir), log: () => {} },
			{ dryRun: false, ...opcoes },
		)
	}

	async function colunas(): Promise<string[]> {
		const pool = new Pool({ connectionString: scratch.url })
		const r = await pool.query(
			"select column_name from information_schema.columns where table_name = 'manual_a' order by column_name",
		)
		await pool.end()
		return r.rows.map(row => row.column_name)
	}

	it('aplica a pendente que só acrescenta e confere a migration da PR pelo created_at e pelo hash', async () => {
		const r = await rodar([BASE, EXTRA, SEGURA], { expect: '0002_segura' })
		expect(r).toMatchObject({
			status: 'applied',
			migrated: [{ tag: '0002_segura', createdAt: 1_700_000_002_000 }],
			expected: { tag: '0002_segura', state: 'applied' },
		})
		expect(manualExitCode(r)).toBe(0)
		expect(await colunas()).toEqual(['b', 'c', 'd', 'id'])
	})

	it('DRY_RUN não toca no banco', async () => {
		const r = await rodar([BASE, EXTRA, SEGURA], { dryRun: true, expect: '0002_segura' })
		expect(r).toMatchObject({ status: 'dry-run', expected: { state: 'pending' } })
		expect(manualExitCode(r)).toBe(1)
		expect(await colunas()).toEqual(['b', 'c', 'id'])
		expect((await banco?.applied())?.count).toBe(2)
	})

	it('CHECK em tabela que já existia: para sem aplicar', async () => {
		const r = await rodar([BASE, EXTRA, CHECK], { expect: '0002_check' })
		expect(r).toMatchObject({ status: 'held', held: ['0002_check'] })
		expect(manualExitCode(r)).toBe(1)
		expect((await banco?.applied())?.count).toBe(2)
	})

	it('CHECK com o código que a parada mostrou: o DRY_RUN não aplica, a rodada sem ele aplica', async () => {
		const parada = await rodar([BASE, EXTRA, CHECK])
		if (parada.status !== 'held') throw new Error(`parou como ${parada.status}`)
		await banco?.close()
		const opcoes = { approveHold: parada.approveWith, expect: '0002_check' }

		expect((await rodar([BASE, EXTRA, CHECK], { ...opcoes, dryRun: true })).status).toBe('dry-run')
		expect((await banco?.applied())?.count).toBe(2)
		await banco?.close()

		const r = await rodar([BASE, EXTRA, CHECK], opcoes)
		expect(r).toMatchObject({ status: 'applied', expected: { tag: '0002_check', state: 'applied' } })
		expect(manualExitCode(r)).toBe(0)
		expect((await banco?.applied())?.count).toBe(3)
	})

	it('migration de outra branch já em produção: para, mesmo com a contagem que o journal desta prevê', async () => {
		// produção recebeu a migration de outra PR (outro `when`); esta branch tem a sua no mesmo lugar do journal
		const outra = {
			tag: '0002_outra_pr',
			sql: 'ALTER TABLE "manual_a" ADD COLUMN "x" text;',
			when: 1_700_000_001_500,
		}
		const daOutra = new PostgresDatabase(scratch.url, pasta([BASE, EXTRA, outra]))
		await daOutra.apply()
		await daOutra.close()

		const r = await rodar([BASE, EXTRA, SEGURA], { expect: '0002_segura' })
		expect(r).toMatchObject({ status: 'unknown', createdAt: [1_700_000_001_500] })
		expect(manualExitCode(r)).toBe(1)
		expect(await colunas()).toEqual(['b', 'c', 'id', 'x'])
	})

	it('com a tabela trancada por outra sessão, desiste no lock_timeout do release e não deixa nada pela metade', async () => {
		const trancador = new Pool({ connectionString: scratch.url, max: 1 })
		const conexao = await trancador.connect()
		await conexao.query('BEGIN')
		await conexao.query('LOCK TABLE "manual_a" IN ACCESS EXCLUSIVE MODE')
		try {
			const inicio = Date.now()
			const erro = await erroDe(rodar([BASE, EXTRA, SEGURA]))
			const causa = (erro as { cause?: { code?: string } }).cause
			expect(causa?.code ?? erro.code).toBe('55P03')
			expect(Date.now() - inicio).toBeLessThan(3_000)
		} finally {
			await conexao.query('ROLLBACK')
			conexao.release()
			await trancador.end()
		}
		expect((await banco?.applied())?.count).toBe(2)
	})
})
