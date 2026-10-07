import { classifyMigration, type Verdict } from './classify'
import { type AppliedState, discoverPending, type Journal } from './pending'
import { type DeployStatus, type Render, TERMINAL_STATUSES } from './render'

export interface Database {
	applied(): Promise<AppliedState>
	/** Aplica todas as pendentes, na ordem do journal, numa transação só. */
	apply(): Promise<void>
}

export interface ApiProbe {
	healthy(): Promise<boolean>
	version(): Promise<{ commit: string | null; migrations: number }>
}

export interface Files {
	journal(): Journal
	migrationSql(tag: string): string
}

export interface ReleaseDeps {
	database: Database
	render: Render
	api: ApiProbe
	files: Files
	/** O commit ainda é a ponta da main? Release de commit velho não pode passar por cima de um mais novo. */
	isLatest(commit: string): Promise<boolean>
	log(line: string): void
	now(): number
	sleep(ms: number): Promise<void>
}

export interface ReleaseOptions {
	commit: string
	dryRun: boolean
	/** Nome da última migration pendente, digitado pelo Gabriel para liberar uma retida. */
	approveHold?: string
	deployTimeoutMs?: number
	pollMs?: number
	verifyAttempts?: number
}

export interface PendingReport {
	tag: string
	verdict: Verdict
	reasons: string[]
}

export type ReleaseResult =
	| { status: 'ok'; migrated: string[]; deployId: string }
	| { status: 'dry-run'; pending: PendingReport[] }
	| { status: 'stale'; reason: string }
	| { status: 'held'; pending: PendingReport[]; approveWith: string }
	| { status: 'drift'; reason: string }
	| { status: 'deploy-failed'; deployStatus: string }
	| { status: 'rolled-back'; reason: string }
	| { status: 'rollback-failed'; reason: string }

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
const short = (sha: string | null) => (sha ? sha.slice(0, 7) : 'nenhum')

async function waitForDeploy(
	deps: ReleaseDeps,
	deployId: string,
	timeoutMs: number,
	pollMs: number,
): Promise<DeployStatus | 'timeout'> {
	const start = deps.now()
	while (true) {
		// Um erro passageiro do Render (429, 5xx, rede) conta como "ainda em andamento": quem manda é o tempo limite.
		const status = await deps.render.deployStatus(deployId).catch(error => {
			deps.log(`falha ao consultar o deploy ${deployId}: ${message(error)}`)
			return null
		})
		if (status && TERMINAL_STATUSES.includes(status)) return status
		if (deps.now() - start >= timeoutMs) return 'timeout'
		await deps.sleep(pollMs)
	}
}

/** `null` quando o que está no ar é o que foi pedido; senão, o motivo. */
async function verify(
	deps: ReleaseDeps,
	expected: { commit: string; migrations: number },
	attempts: number,
	pollMs: number,
): Promise<string | null> {
	let last = 'sem resposta da API'
	for (let attempt = 0; attempt < attempts; attempt++) {
		try {
			const healthy = await deps.api.healthy()
			const version = await deps.api.version()
			if (!healthy) last = '/health não respondeu ok'
			else if (version.commit !== expected.commit) {
				last = `no ar está o commit ${short(version.commit)}, o esperado era ${short(expected.commit)}`
			} else if (version.migrations !== expected.migrations) {
				last = `o banco está com ${version.migrations} migrations, o esperado era ${expected.migrations}`
			} else return null
		} catch (error) {
			last = `falha ao consultar a API: ${message(error)}`
		}
		if (attempt < attempts - 1) await deps.sleep(pollMs)
	}
	return last
}

async function rollBack(
	deps: ReleaseDeps,
	previous: string | null,
	reason: string,
	timeoutMs: number,
	pollMs: number,
	cancelId?: string,
): Promise<ReleaseResult> {
	if (!previous) return { status: 'rollback-failed', reason: `${reason}; não havia deploy anterior no ar` }
	if (cancelId) {
		// O deploy que estourou o tempo ainda pode terminar depois do rollback e deixar a produção no commit sem conferir.
		await deps.render.cancelDeploy(cancelId).catch(error => {
			deps.log(`não consegui cancelar o deploy ${cancelId}: ${message(error)}`)
		})
	}
	try {
		const rollbackId = await deps.render.rollback(previous)
		const status = await waitForDeploy(deps, rollbackId, timeoutMs, pollMs)
		if (status !== 'live')
			return { status: 'rollback-failed', reason: `${reason}; o rollback terminou como ${status}` }
		return { status: 'rolled-back', reason }
	} catch (error) {
		return { status: 'rollback-failed', reason: `${reason}; o rollback falhou: ${message(error)}` }
	}
}

export async function release(deps: ReleaseDeps, options: ReleaseOptions): Promise<ReleaseResult> {
	const { database, render, files, log } = deps
	const timeoutMs = options.deployTimeoutMs ?? 10 * 60_000
	const pollMs = options.pollMs ?? 5_000
	const attempts = options.verifyAttempts ?? 6

	if (!options.dryRun && !(await deps.isLatest(options.commit))) {
		return {
			status: 'stale',
			reason: `o commit ${short(options.commit)} já não é a ponta da main: há um release mais novo na fila`,
		}
	}

	const journal = files.journal()
	const found = discoverPending(journal, await database.applied())
	if (found.kind === 'drift') return { status: 'drift', reason: found.reason }

	const pending: PendingReport[] =
		found.kind === 'pending'
			? found.migrations.map(migration => ({
					tag: migration.tag,
					...classifyMigration(files.migrationSql(migration.tag)),
				}))
			: []
	log(`migrations pendentes: ${pending.map(p => `${p.tag} (${p.verdict})`).join(', ') || 'nenhuma'}`)

	if (options.dryRun) return { status: 'dry-run', pending }

	const approveWith = pending.at(-1)?.tag ?? ''
	if (pending.some(p => p.verdict === 'hold') && options.approveHold !== approveWith) {
		return { status: 'held', pending, approveWith }
	}

	if (pending.length) {
		await database.apply()
		const after = await database.applied()
		if (after.count !== journal.entries.length) {
			return {
				status: 'drift',
				reason: `depois de aplicar, o banco registra ${after.count} migrations e o journal tem ${journal.entries.length}`,
			}
		}
		log('migrations aplicadas')
	}

	let previous: string | null
	let deployId: string
	try {
		previous = await render.liveDeployId()
		deployId = await render.createDeploy(options.commit)
	} catch (error) {
		// As migrations seguras já foram aplicadas (só adicionam), então a API que está no ar segue funcionando.
		return { status: 'deploy-failed', deployStatus: `erro ao falar com o Render: ${message(error)}` }
	}
	log(`deploy ${deployId} pedido para o commit ${short(options.commit)}`)

	const outcome = await waitForDeploy(deps, deployId, timeoutMs, pollMs)
	if (outcome === 'timeout') {
		return rollBack(
			deps,
			previous,
			'tempo esgotado esperando o deploy ficar no ar',
			timeoutMs,
			pollMs,
			deployId,
		)
	}
	// Se o deploy falha sozinho, o Render mantém a versão antiga no ar: não há o que desfazer.
	if (outcome !== 'live') return { status: 'deploy-failed', deployStatus: outcome }

	const problem = await verify(
		deps,
		{ commit: options.commit, migrations: journal.entries.length },
		attempts,
		pollMs,
	)
	if (problem) return rollBack(deps, previous, problem, timeoutMs, pollMs)

	return { status: 'ok', migrated: pending.map(p => p.tag), deployId }
}
