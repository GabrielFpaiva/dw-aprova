import { createHash } from 'node:crypto'
import { classifyMigration, type Verdict } from './classify'
import { type AppliedState, discoverPending, type Journal } from './pending'
import { type DeployStatus, type Render, TERMINAL_STATUSES } from './render'

export interface Database {
	applied(): Promise<AppliedState>
	/** O sha256 que o drizzle gravou para cada migration aplicada, pela data (`created_at` = `when`). */
	appliedHashes(): Promise<{ createdAt: number; hash: string }[]>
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
	/** O CI deste commit exato terminou verde? Vale para o disparo automático e para o clique manual. */
	ciPassed(commit: string): Promise<boolean>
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
	// `edited`: migrations cujo SQL no repositório já não é o que foi aplicado em produção (aviso, não bloqueio).
	| { status: 'ok'; migrated: string[]; deployId: string; edited?: string[] }
	| { status: 'dry-run'; pending: PendingReport[]; edited?: string[] }
	| { status: 'stale'; reason: string }
	| { status: 'held'; pending: PendingReport[]; approveWith: string; edited?: string[] }
	| { status: 'drift'; reason: string }
	| { status: 'ci-not-green'; reason: string }
	// `appliedHeld`: migrations retidas, liberadas à mão e já aplicadas. Elas podem ter apagado algo que a API
	// anterior usa, então a volta atrás deixa de ser garantia de uma API funcionando.
	| { status: 'deploy-failed'; deployStatus: string; appliedHeld?: string[] }
	| { status: 'rolled-back'; reason: string; appliedHeld?: string[] }
	| { status: 'rollback-failed'; reason: string; appliedHeld?: string[] }

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
const editedInfo = (edited: string[]) => (edited.length ? { edited } : {})
const heldInfo = (held: string[]) => (held.length ? { appliedHeld: held } : {})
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
	appliedHeld: string[] = [],
): Promise<ReleaseResult> {
	if (cancelId) {
		// O deploy que estourou o tempo ainda pode terminar depois e deixar a produção no commit sem conferir: cancela
		// antes de tudo, inclusive quando não há deploy anterior para onde voltar.
		await deps.render.cancelDeploy(cancelId).catch(error => {
			deps.log(`não consegui cancelar o deploy ${cancelId}: ${message(error)}`)
		})
	}
	if (!previous) {
		return {
			status: 'rollback-failed',
			reason: `${reason}; não havia deploy anterior no ar`,
			...heldInfo(appliedHeld),
		}
	}
	try {
		const rollbackId = await deps.render.rollback(previous)
		const status = await waitForDeploy(deps, rollbackId, timeoutMs, pollMs)
		if (status !== 'live') {
			return {
				status: 'rollback-failed',
				reason: `${reason}; o rollback terminou como ${status}`,
				...heldInfo(appliedHeld),
			}
		}
		return { status: 'rolled-back', reason, ...heldInfo(appliedHeld) }
	} catch (error) {
		return {
			status: 'rollback-failed',
			reason: `${reason}; o rollback falhou: ${message(error)}`,
			...heldInfo(appliedHeld),
		}
	}
}

/**
 * Migrations cujo arquivo no repositório já não bate com o hash que o drizzle gravou ao aplicá-las em produção.
 * Só avisa: o histórico tem migrations editadas depois de criadas, e bloquear por isso travaria o primeiro ensaio.
 */
export async function editedMigrations(
	deps: Pick<ReleaseDeps, 'database' | 'files'>,
	journal: Journal,
	lastCreatedAt: number | null,
): Promise<{ edited: string[]; missing: string[] }> {
	const recorded = new Map((await deps.database.appliedHashes()).map(row => [row.createdAt, row.hash]))
	const edited: string[] = []
	const missing: string[] = []
	for (const entry of journal.entries) {
		const hash = recorded.get(entry.when)
		if (hash === undefined) {
			// Pela data, esta migration já deveria estar aplicada; sem registro dela no banco, o histórico não é o do repositório.
			if (lastCreatedAt !== null && entry.when <= lastCreatedAt) missing.push(entry.tag)
			continue
		}
		if (hash !== createHash('sha256').update(deps.files.migrationSql(entry.tag)).digest('hex'))
			edited.push(entry.tag)
	}
	return { edited, missing }
}

/**
 * O que o Gabriel digita para liberar migration retida: o nome da última pendente e um hash curto do SQL de TODAS as
 * pendentes. Se o SQL mudar depois da revisão, o código muda e a aprovação antiga deixa de valer.
 */
export function approvalCode(pending: PendingReport[], files: Files): string {
	const material = pending.map(p => `${p.tag}\n${files.migrationSql(p.tag)}`).join('\n--\n')
	return `${pending.at(-1)?.tag ?? ''}@${createHash('sha256').update(material).digest('hex').slice(0, 8)}`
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

	if (!options.dryRun && !(await deps.ciPassed(options.commit))) {
		return {
			status: 'ci-not-green',
			reason: `o CI do commit ${short(options.commit)} não terminou verde (ou ainda está rodando)`,
		}
	}

	const journal = files.journal()
	const appliedState = await database.applied()
	const found = discoverPending(journal, appliedState)
	if (found.kind === 'drift') return { status: 'drift', reason: found.reason }

	const { edited, missing } = await editedMigrations(deps, journal, appliedState.lastCreatedAt)
	if (missing.length) {
		return {
			status: 'drift',
			reason: `pela data, ${missing.map(tag => `\`${tag}\``).join(', ')} já deveria estar aplicada, mas não há registro dela em drizzle.__drizzle_migrations`,
		}
	}
	const pending: PendingReport[] =
		found.kind === 'pending'
			? found.migrations.map(migration => ({
					tag: migration.tag,
					...classifyMigration(files.migrationSql(migration.tag)),
				}))
			: []
	log(`migrations pendentes: ${pending.map(p => `${p.tag} (${p.verdict})`).join(', ') || 'nenhuma'}`)

	if (options.dryRun) return { status: 'dry-run', pending, ...editedInfo(edited) }

	const approveWith = approvalCode(pending, files)
	if (pending.some(p => p.verdict === 'hold') && options.approveHold !== approveWith) {
		return { status: 'held', pending, approveWith, ...editedInfo(edited) }
	}

	// Só chega aqui com retida se o Gabriel digitou a aprovação: elas vão ser aplicadas agora.
	const appliedHeld = pending.filter(p => p.verdict === 'hold').map(p => p.tag)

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
		return {
			status: 'deploy-failed',
			deployStatus: `erro ao falar com o Render: ${message(error)}`,
			...heldInfo(appliedHeld),
		}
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
			appliedHeld,
		)
	}
	// Se o deploy falha sozinho, o Render mantém a versão antiga no ar: não há o que desfazer.
	if (outcome !== 'live') return { status: 'deploy-failed', deployStatus: outcome, ...heldInfo(appliedHeld) }

	const problem = await verify(
		deps,
		{ commit: options.commit, migrations: journal.entries.length },
		attempts,
		pollMs,
	)
	if (problem) return rollBack(deps, previous, problem, timeoutMs, pollMs, undefined, appliedHeld)

	return { status: 'ok', migrated: pending.map(p => p.tag), deployId, ...editedInfo(edited) }
}
