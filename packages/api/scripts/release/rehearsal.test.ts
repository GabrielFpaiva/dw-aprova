import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import { HttpApiProbe } from './api'
import { PostgresDatabase } from './database'
import { MigrationFiles } from './files'
import { type ReleaseResult, release } from './release'
import { RenderClient } from './render'
import { FakePlatform } from './testing/fake-platform'
import { writeMigrations } from './testing/migrations-folder'
import { createScratchDatabase, type ScratchDatabase } from './testing/scratch-db'

const BASE = { tag: '0000_base', sql: 'CREATE TABLE "rehearsal_a" ("id" integer PRIMARY KEY);' }
const EXTRA = { tag: '0001_extra', sql: 'ALTER TABLE "rehearsal_a" ADD COLUMN "b" text;' }
const SEGURA = { tag: '0002_segura', sql: 'ALTER TABLE "rehearsal_a" ADD COLUMN "c" text;' }
const DESTRUTIVA = { tag: '0002_destrutiva', sql: 'ALTER TABLE "rehearsal_a" DROP COLUMN "b";' }

const COMMIT_NOVO = 'c'.repeat(40)
const HOOK_TIMEOUT_MS = 30_000

/**
 * O ensaio do release inteiro sem tocar em produção: Postgres local de verdade (banco descartável), os adaptadores
 * reais conversando por HTTP com um Render de mentira, e migrations sintéticas.
 */
describe('ensaio do release', () => {
	let scratch: ScratchDatabase
	let pastas: string[]
	let plataforma: FakePlatform | undefined
	let banco: PostgresDatabase | undefined

	// CREATE/DROP DATABASE pode passar dos 5 s padrão dos hooks quando o Postgres está ocupado.
	beforeEach(async () => {
		scratch = await createScratchDatabase()
		pastas = []
	}, HOOK_TIMEOUT_MS)

	afterEach(async () => {
		plataforma?.stop()
		await banco?.close()
		plataforma = undefined
		banco = undefined
		await scratch.drop()
		for (const pasta of pastas) rmSync(pasta, { recursive: true, force: true })
	}, HOOK_TIMEOUT_MS)

	function pasta(entradas: { tag: string; sql: string }[]): string {
		const dir = mkdtempSync(join(tmpdir(), 'release-rehearsal-'))
		pastas.push(dir)
		writeMigrations(dir, entradas)
		return dir
	}

	/** Banco já nas duas primeiras migrations; a terceira é a pendente. Roda o release de verdade. */
	async function ensaiar(
		terceira: { tag: string; sql: string },
		opcoes: {
			outcome?: 'live' | 'build_failed' | 'stuck'
			deployTimeoutMs?: number
			wrongCommit?: string
			approveHold?: string
			dryRun?: boolean
		} = {},
	): Promise<ReleaseResult> {
		plataforma?.stop()
		await banco?.close()
		banco = undefined
		const completa = pasta([BASE, EXTRA, terceira])
		const preparo = new PostgresDatabase(scratch.url, pasta([BASE, EXTRA]))
		await preparo.apply()
		await preparo.close()

		banco = new PostgresDatabase(scratch.url, completa)
		plataforma = new FakePlatform({
			outcome: opcoes.outcome,
			wrongCommit: opcoes.wrongCommit,
			countMigrations: async () => (await banco?.applied())?.count ?? 0,
		})
		const url = plataforma.start()

		return release(
			{
				database: banco,
				render: new RenderClient({ apiKey: 'k', serviceId: 'srv-test', baseUrl: `${url}/v1` }),
				api: new HttpApiProbe(url),
				files: new MigrationFiles(completa),
				isLatest: async () => true,
				ciPassed: async () => true,
				log: () => {},
				now: () => Date.now(),
				sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
			},
			{
				commit: COMMIT_NOVO,
				dryRun: opcoes.dryRun ?? false,
				approveHold: opcoes.approveHold,
				pollMs: 10,
				deployTimeoutMs: opcoes.deployTimeoutMs ?? 5_000,
				verifyAttempts: 3,
			},
		)
	}

	async function colunas(): Promise<string[]> {
		const pool = new Pool({ connectionString: scratch.url })
		const { rows } = await pool.query(
			"select column_name from information_schema.columns where table_name = 'rehearsal_a'",
		)
		await pool.end()
		return rows.map(r => r.column_name).sort()
	}

	it('caminho feliz: migration segura aplicada, deploy do commit novo, versão conferida', async () => {
		const resultado = await ensaiar(SEGURA)
		expect(resultado).toMatchObject({ status: 'ok', migrated: ['0002_segura'] })
		expect(await colunas()).toEqual(['b', 'c', 'id'])
		expect(plataforma?.liveCommit()).toBe(COMMIT_NOVO)
	})

	it('migration destrutiva sem ok: nada é aplicado e nenhum deploy é pedido', async () => {
		const resultado = await ensaiar(DESTRUTIVA)
		expect(resultado).toMatchObject({ status: 'held' })
		expect(resultado.status === 'held' && resultado.approveWith).toMatch(/^0002_destrutiva@[0-9a-f]{8}$/)
		expect(await colunas()).toEqual(['b', 'id'])
		expect(plataforma?.requests.some(r => r.startsWith('POST') && r.includes('/deploys'))).toBe(false)
	})

	it('migration destrutiva com o ok digitado: aplica e faz o deploy', async () => {
		const retida = await ensaiar(DESTRUTIVA)
		const codigo = retida.status === 'held' ? retida.approveWith : ''
		const resultado = await ensaiar(DESTRUTIVA, { approveHold: codigo })
		expect(resultado.status).toBe('ok')
		expect(await colunas()).toEqual(['id'])
	})

	it('dry-run contra o banco: mostra o plano e não muda nada', async () => {
		const resultado = await ensaiar(DESTRUTIVA, { dryRun: true })
		expect(resultado).toMatchObject({
			status: 'dry-run',
			pending: [{ tag: '0002_destrutiva', verdict: 'hold' }],
		})
		expect(await colunas()).toEqual(['b', 'id'])
	})

	it('deploy que falha: registra, mantém a versão antiga e não pede rollback', async () => {
		const resultado = await ensaiar(SEGURA, { outcome: 'build_failed' })
		expect(resultado).toEqual({ status: 'deploy-failed', deployStatus: 'build_failed' })
		expect(plataforma?.requests.some(r => r.includes('/rollback'))).toBe(false)
		expect(plataforma?.liveCommit()).not.toBe(COMMIT_NOVO)
	})

	it('deploy que fica preso: cancela o deploy e volta ao commit anterior', async () => {
		const resultado = await ensaiar(SEGURA, { outcome: 'stuck', deployTimeoutMs: 300 })
		expect(resultado).toMatchObject({ status: 'rolled-back' })
		const pedidos = plataforma?.requests ?? []
		const cancelou = pedidos.findIndex(r => r.startsWith('POST') && r.endsWith('/deploys/dep-new/cancel'))
		const voltou = pedidos.findIndex(r => r.startsWith('POST') && r.endsWith('/rollback'))
		expect(cancelou).toBeGreaterThanOrEqual(0)
		expect(cancelou).toBeLessThan(voltou)
		expect(plataforma?.liveCommit()).not.toBe(COMMIT_NOVO)
	})

	it('versão errada no ar: pede o rollback e a plataforma volta ao commit anterior', async () => {
		const resultado = await ensaiar(SEGURA, { wrongCommit: 'd'.repeat(40) })
		expect(resultado).toMatchObject({ status: 'rolled-back' })
		expect(plataforma?.requests.some(r => r.startsWith('POST') && r.includes('/rollback'))).toBe(true)
		expect(plataforma?.liveCommit()).not.toBe(COMMIT_NOVO)
	})
})
