import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { classifyMigration } from './classify'
import { PostgresDatabase } from './database'
import { MigrationFiles } from './files'
import { assertProductionDatabase, assertVerifiedTls } from './guard'
import { discoverPending, type Journal } from './pending'
import { approvalCode, type Database, editedMigrations, type Files, type PendingReport } from './release'

/**
 * A migração de produção à mão, enquanto o Actions está parado (cobrança, desde 09/10) e o Render publica a `main`
 * sozinho: o mesmo caminho do release até o deploy, e nada depois dele. Lê o banco, confere que ele conta a mesma
 * história do journal (cada migration pelo `created_at` e pelo hash, não só a contagem), aplica só o que o
 * classificador deixa passar sozinho (`auto`) e para em qualquer `hold`, deriva ou migration desconhecida. Só o `hold`
 * tem saída: o código do release em `APPROVE_HOLD`, com o ok do Gabriel para aquele código.
 *
 * Sem Render e sem GitHub. Rode de dentro de `packages/api`:
 *
 *   RELEASE_DATABASE_URL='postgresql://…:5432/postgres?sslmode=verify-full&sslrootcert=/tmp/supabase-ca.crt' \
 *   EXPECT_MIGRATION=0075_nome DRY_RUN=true bun scripts/release/manual.ts
 *
 * `DRY_RUN=true` só mostra o plano. `EXPECT_MIGRATION` é a migration da PR: a saída diz se ela está em produção com o
 * `created_at` e o hash do journal, e sai com 1 se não estiver, inclusive no `DRY_RUN` (a saída 0 é o sinal para
 * mesclar). Passo a passo em
 * `docs/release-pipeline.md`, "Migração à mão enquanto o Actions está parado".
 */

export interface ManualDeps {
	database: Database
	files: Files
	log(line: string): void
}

export interface ManualOptions {
	dryRun: boolean
	/** A migration da PR, pelo nome (`tag` do journal). */
	expect?: string
	/** O código das pendentes (`approvalCode`) que o Gabriel liberou: nome e hash do SQL de todas. */
	approveHold?: string
}

export interface MigrationIdentity {
	tag: string
	createdAt: number
}

export type ExpectedState = 'applied' | 'pending' | 'edited' | 'not-in-journal'

export interface Expected {
	tag: string
	createdAt: number | null
	state: ExpectedState
}

export type ManualResult =
	| { status: 'applied'; migrated: MigrationIdentity[]; edited: string[]; expected?: Expected }
	| { status: 'up-to-date'; last: MigrationIdentity | null; edited: string[]; expected?: Expected }
	/** `approveWith` só vem com alguma retida na fila. */
	| {
			status: 'dry-run'
			pending: PendingReport[]
			edited: string[]
			approveWith?: string
			expected?: Expected
	  }
	| { status: 'held'; pending: PendingReport[]; held: string[]; approveWith: string; expected?: Expected }
	/** `afterApply`: achada depois do `apply`, com o banco já mudado. */
	| { status: 'drift'; reason: string; afterApply?: true }
	/** Linhas de `drizzle.__drizzle_migrations` cujo `created_at` o journal desta branch não tem. */
	| { status: 'unknown'; createdAt: number[] }

const sha256 = (sql: string) => createHash('sha256').update(sql).digest('hex')
const list = (tags: string[]) => tags.map(tag => `\`${tag}\``).join(', ')

function expectedState(
	tag: string | undefined,
	journal: Journal,
	rows: { createdAt: number; hash: string }[],
	files: Files,
): Expected | undefined {
	if (!tag) return undefined
	const entry = journal.entries.find(e => e.tag === tag)
	if (!entry) return { tag, createdAt: null, state: 'not-in-journal' }
	const row = rows.find(r => r.createdAt === entry.when)
	if (!row) return { tag, createdAt: entry.when, state: 'pending' }
	return {
		tag,
		createdAt: entry.when,
		state: row.hash === sha256(files.migrationSql(tag)) ? 'applied' : 'edited',
	}
}

export async function manualMigrate(deps: ManualDeps, options: ManualOptions): Promise<ManualResult> {
	const { database, files, log } = deps
	const journal = files.journal()
	const known = new Set(journal.entries.map(entry => entry.when))

	// Antes da contagem: uma migration de outra PR aplicada em produção pode deixar a contagem igual à do journal.
	const rows = await database.appliedHashes()
	const unknown = rows.filter(row => !known.has(row.createdAt)).map(row => row.createdAt)
	if (unknown.length) return { status: 'unknown', createdAt: unknown }

	const state = await database.applied()
	// Antes da contagem também: ela só diria "3 registradas, o journal prevê 4", e o nome é o que se procura.
	const { edited, missing } = await editedMigrations({ database, files }, journal, state.lastCreatedAt)
	if (missing.length) {
		return {
			status: 'drift',
			reason: `pela data, ${list(missing)} já deveria estar aplicada, mas não há registro dela em drizzle.__drizzle_migrations (o migrator a pularia sem erro)`,
		}
	}
	const found = discoverPending(journal, state)
	if (found.kind === 'drift') return { status: 'drift', reason: found.reason }

	const pending: PendingReport[] =
		found.kind === 'pending'
			? found.migrations.map(m => ({ tag: m.tag, ...classifyMigration(files.migrationSql(m.tag)) }))
			: []
	log(
		`produção: ${state.count} migrations registradas; pendentes: ${pending.map(p => `${p.tag} (${p.verdict})`).join(', ') || 'nenhuma'}`,
	)
	const expected = expectedState(options.expect, journal, rows, files)

	const held = pending.filter(p => p.verdict === 'hold').map(p => p.tag)
	const approveWith = approvalCode(pending, files)

	if (options.dryRun) {
		return { status: 'dry-run', pending, edited, ...(held.length ? { approveWith } : {}), expected }
	}

	// O migrator aplica todas as pendentes numa transação só: com uma retida na fila sem o código, nenhuma vai.
	if (held.length && options.approveHold !== approveWith) {
		return { status: 'held', pending, held, approveWith, expected }
	}

	if (!pending.length) {
		const newest = [...journal.entries].sort((a, b) => a.when - b.when).at(-1)
		return {
			status: 'up-to-date',
			last: newest ? { tag: newest.tag, createdAt: newest.when } : null,
			edited,
			expected,
		}
	}

	// O drizzle relê o arquivo ao aplicar: a conferência de depois é com o SQL classificado e aprovado, não com o do disco.
	const checked = new Map(pending.map(p => [p.tag, sha256(files.migrationSql(p.tag))]))
	await database.apply()
	const after = await database.appliedHashes()
	if (after.length !== journal.entries.length) {
		return {
			status: 'drift',
			afterApply: true,
			reason: `depois de aplicar, o banco registra ${after.length} migrations e o journal tem ${journal.entries.length}`,
		}
	}
	const migrated = found.kind === 'pending' ? found.migrations : []
	const wrong = migrated.filter(m => after.find(row => row.createdAt === m.when)?.hash !== checked.get(m.tag))
	if (wrong.length) {
		return {
			status: 'drift',
			afterApply: true,
			reason: `depois de aplicar, ${list(wrong.map(m => m.tag))} não está registrada com o created_at e o hash do SQL conferido antes`,
		}
	}
	log('migrations aplicadas')
	return {
		status: 'applied',
		migrated: migrated.map(m => ({ tag: m.tag, createdAt: m.when })),
		edited,
		expected: expectedState(options.expect, journal, after, files),
	}
}

/**
 * Com `EXPECT_MIGRATION`, a saída 0 é o sinal para mesclar: só vale com a migration da PR já em produção, com o
 * `created_at` e o hash do journal, em qualquer modo. O `DRY_RUN` com ela pendente sai 1 (review da #283: quem decide
 * pelo código de saída mesclaria antes da migration, o incidente da 0074). Sem ela, o `DRY_RUN` é só o plano.
 */
export function manualExitCode(result: ManualResult): 0 | 1 {
	switch (result.status) {
		case 'applied':
		case 'up-to-date':
		case 'dry-run':
			return result.expected && result.expected.state !== 'applied' ? 1 : 0
		default:
			return 1
	}
}

function expectedLine(expected: Expected | undefined, dryRun = false): string | null {
	if (!expected) return null
	const nome = `\`${expected.tag}\` (created_at ${expected.createdAt})`
	switch (expected.state) {
		case 'applied':
			return `${nome} está aplicada em produção, com o mesmo SQL do journal. Pode mesclar.`
		case 'pending':
			return dryRun
				? `${nome} ainda não está aplicada em produção (pendente: rode sem DRY_RUN). Não mescle.`
				: `${nome} ainda não está aplicada em produção. Não mescle.`
		case 'edited':
			return `${nome} está em produção com outro SQL (o hash não é o do arquivo): a migration mudou depois de aplicada. Não mescle; fale com o Gabriel.`
		case 'not-in-journal':
			return `\`${expected.tag}\` não está no journal desta branch: confira o nome (é o \`tag\` do \`_journal.json\`).`
	}
}

function editedLine(edited: string[]): string | null {
	if (!edited.length) return null
	return `Atenção: o SQL destas, já aplicadas, não é o do arquivo: ${list(edited)} (o histórico tem edições antigas; confira se não é a da PR).`
}

function pendingTable(pending: PendingReport[]): string {
	if (!pending.length) return 'Nenhuma migration pendente.'
	return pending
		.map(
			p =>
				`- \`${p.tag}\`: ${p.verdict === 'auto' ? 'passa sozinha' : 'espera o Gabriel'}${p.reasons.length ? ` (${p.reasons.join('; ')})` : ''}`,
		)
		.join('\n')
}

function approveLine(code: string | undefined): string | null {
	if (!code) return null
	return `Para aplicar a retida, só com o ok do Gabriel para este código: rode sem DRY_RUN e com APPROVE_HOLD='${code}'. Ele vem do SQL de todas as pendentes: se o SQL mudar, o código muda e o ok antigo não vale.`
}

export function summarizeManual(result: ManualResult): string {
	const parts: (string | null)[] = []
	switch (result.status) {
		case 'applied':
			parts.push(
				'Migrations aplicadas em produção:',
				...result.migrated.map(m => `- \`${m.tag}\` (created_at ${m.createdAt}), com o hash do arquivo`),
				editedLine(result.edited),
				expectedLine(result.expected),
			)
			break
		case 'up-to-date':
			parts.push(
				`Produção está em dia com o journal${result.last ? ` (última: \`${result.last.tag}\`, created_at ${result.last.createdAt})` : ''}. Nada foi aplicado.`,
				editedLine(result.edited),
				expectedLine(result.expected),
			)
			break
		case 'dry-run':
			parts.push(
				'Ensaio (DRY_RUN): nada foi aplicado.',
				pendingTable(result.pending),
				approveLine(result.approveWith),
				editedLine(result.edited),
				expectedLine(result.expected, true),
			)
			break
		case 'held':
			parts.push(
				`Parado: ${list(result.held)} espera o Gabriel (pode recusar escrita da API que está no ar ou apagar o que ela usa). Nada foi aplicado.`,
				pendingTable(result.pending),
				approveLine(result.approveWith),
				expectedLine(result.expected),
			)
			break
		case 'drift':
			parts.push(
				`Parado por divergência: ${result.reason}. ${result.afterApply ? 'O banco pode já ter mudado' : 'Nada foi aplicado'}; produção e repositório não contam a mesma história. ${result.afterApply ? 'Não mescle nem rode de novo: fale' : 'Fale'} com o Gabriel.`,
			)
			break
		case 'unknown':
			parts.push(
				`Parado: produção tem migration que o journal desta branch não tem (created_at ${result.createdAt.join(', ')}). Ela veio de outra branch ou foi aplicada à mão. Nada foi aplicado: atualize a branch com a \`main\` ou fale com o Gabriel.`,
			)
			break
	}
	return parts.filter((p): p is string => p !== null).join('\n')
}

export interface ManualConfig {
	databaseUrl: string
	dryRun: boolean
	expect?: string
	approveHold?: string
}

/** Só `RELEASE_DATABASE_URL`, nunca `DATABASE_URL` (o `.env` da raiz é o remoto), e só com o certificado conferido. */
export function parseManualConfig(
	env: Record<string, string | undefined>,
	fileExists: (path: string) => boolean,
): ManualConfig {
	const url = assertVerifiedTls(assertProductionDatabase(env.RELEASE_DATABASE_URL?.trim()), fileExists)
	// `DRY_RUN=1` era lido como "não é ensaio": com o código ao lado, aplicaria a retida de quem só queria o plano.
	if (env.DRY_RUN && env.DRY_RUN !== 'true' && env.DRY_RUN !== 'false') {
		throw new Error(`DRY_RUN só aceita true ou false (veio "${env.DRY_RUN}")`)
	}
	return {
		databaseUrl: url,
		dryRun: env.DRY_RUN === 'true',
		expect: env.EXPECT_MIGRATION?.trim() || undefined,
		approveHold: env.APPROVE_HOLD?.trim() || undefined,
	}
}

const MIGRATIONS = join(import.meta.dir, '../../src/shared/db/drizzle/migrations')

async function main(): Promise<number> {
	const config = parseManualConfig(process.env, existsSync)
	const target = new URL(config.databaseUrl)
	console.log(
		`alvo: ${target.hostname}:${target.port || '5432'}${target.pathname}${config.dryRun ? ' (DRY_RUN)' : ''}`,
	)
	const database = new PostgresDatabase(config.databaseUrl, MIGRATIONS)
	try {
		const result = await manualMigrate(
			{ database, files: new MigrationFiles(MIGRATIONS), log: line => console.log(line) },
			{ dryRun: config.dryRun, expect: config.expect, approveHold: config.approveHold },
		)
		console.log(summarizeManual(result))
		return manualExitCode(result)
	} finally {
		await database.close()
	}
}

if (import.meta.main) {
	process.exit(
		await main().catch(error => {
			console.error(error instanceof Error ? error.message : String(error))
			return 1
		}),
	)
}
