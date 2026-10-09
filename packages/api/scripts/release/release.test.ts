import { describe, expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import type { AppliedState, Journal } from './pending'
import { type ApiProbe, type Database, type Files, type ReleaseDeps, release } from './release'
import type { DeployStatus, Render } from './render'

const COMMIT = 'a'.repeat(40)
const OUTRO_COMMIT = 'b'.repeat(40)

const journal: Journal = {
	entries: [
		{ idx: 0, when: 100, tag: '0000_base' },
		{ idx: 1, when: 200, tag: '0001_extra' },
		{ idx: 2, when: 300, tag: '0002_nova' },
	],
}

const SQL: Record<string, string> = {
	'0000_base': 'CREATE TABLE "a" ("id" uuid);',
	'0001_extra': 'ALTER TABLE "a" ADD COLUMN "b" text;',
	'0002_nova': 'ALTER TABLE "a" ADD COLUMN "c" text;',
}

const PERIGOSA: Record<string, string> = { ...SQL, '0002_nova': 'ALTER TABLE "a" DROP COLUMN "b";' }

type Versao = { commit: string | null; migrations: number }

interface Cenario {
	applied: AppliedState
	sql: Record<string, string>
	statuses: Array<DeployStatus | Error>
	versions: Array<Versao | Error>
	healthy: boolean
	previous: string | null
	rollbackStatuses: DeployStatus[]
	countDepoisDeAplicar: number
	latest: boolean
	ciGreen: boolean
	createDeployError: Error | null
	cancelError: Error | null
	editadas: string[]
	hashesAusentes: string[]
}

function montar(sobrescrever: Partial<Cenario> = {}) {
	const o: Cenario = {
		applied: { count: 3, lastCreatedAt: 300 },
		sql: SQL,
		statuses: ['build_in_progress', 'live'],
		versions: [{ commit: COMMIT, migrations: 3 }],
		healthy: true,
		previous: 'dep-old',
		rollbackStatuses: ['live'],
		countDepoisDeAplicar: 3,
		latest: true,
		ciGreen: true,
		createDeployError: null,
		cancelError: null,
		editadas: [],
		hashesAusentes: [],
		...sobrescrever,
	}
	const events: string[] = []
	let clock = 0
	let applied = o.applied
	const statuses = [...o.statuses]
	const versions = [...o.versions]
	const rollbackStatuses = [...o.rollbackStatuses]

	const database: Database = {
		applied: async () => applied,
		appliedHashes: async () =>
			journal.entries
				.filter(e => e.when <= (applied.lastCreatedAt ?? 0) && !o.hashesAusentes.includes(e.tag))
				.map(e => ({
					createdAt: e.when,
					hash: o.editadas.includes(e.tag)
						? 'hash-de-outra-versao'
						: createHash('sha256')
								.update(o.sql[e.tag] ?? '')
								.digest('hex'),
				})),
		apply: async () => {
			events.push('apply')
			applied = { count: o.countDepoisDeAplicar, lastCreatedAt: 300 }
		},
	}
	const render: Render = {
		liveDeployId: async () => o.previous,
		createDeploy: async commit => {
			events.push(`createDeploy:${commit.slice(0, 7)}`)
			if (o.createDeployError) throw o.createDeployError
			return 'dep-new'
		},
		deployStatus: async id => {
			events.push(`status:${id}`)
			const lista = id === 'dep-new' ? statuses : rollbackStatuses
			const atual = (lista.length > 1 ? lista.shift() : lista[0]) as DeployStatus | Error
			if (atual instanceof Error) throw atual
			return atual
		},
		cancelDeploy: async id => {
			events.push(`cancel:${id}`)
			if (o.cancelError) throw o.cancelError
		},
		rollback: async id => {
			events.push(`rollback:${id}`)
			return 'dep-rollback'
		},
	}
	const api: ApiProbe = {
		healthy: async () => o.healthy,
		version: async () => {
			const v = (versions.length > 1 ? versions.shift() : versions[0]) as Versao | Error
			if (v instanceof Error) throw v
			return v
		},
	}
	const files: Files = { journal: () => journal, migrationSql: tag => o.sql[tag] ?? '' }
	const deps: ReleaseDeps = {
		database,
		render,
		api,
		files,
		isLatest: async () => o.latest,
		ciPassed: async () => o.ciGreen,
		log: () => {},
		now: () => clock,
		sleep: async ms => {
			clock += ms
		},
	}
	return { deps, events }
}

const opcoes = { commit: COMMIT, dryRun: false, deployTimeoutMs: 60_000, pollMs: 1_000, verifyAttempts: 3 }

/** O código que o release mostra para liberar a migration retida: nome e hash do SQL revisado. */
async function codigoDe(cenario: Partial<Cenario>): Promise<string> {
	const { deps } = montar(cenario)
	const resultado = await release(deps, opcoes)
	if (resultado.status !== 'held') throw new Error('o cenário deveria ficar retido')
	return resultado.approveWith
}

describe('release: caminho feliz', () => {
	it('sem migration pendente, ainda faz o deploy (release interrompido antes retoma)', async () => {
		const { deps, events } = montar()
		expect(await release(deps, opcoes)).toEqual({ status: 'ok', migrated: [], deployId: 'dep-new' })
		expect(events).not.toContain('apply')
		expect(events).toContain('createDeploy:aaaaaaa')
	})

	it('migration segura: aplica ANTES de pedir o deploy', async () => {
		const { deps, events } = montar({ applied: { count: 2, lastCreatedAt: 200 } })
		const resultado = await release(deps, opcoes)
		expect(resultado).toEqual({ status: 'ok', migrated: ['0002_nova'], deployId: 'dep-new' })
		expect(events.indexOf('apply')).toBeGreaterThanOrEqual(0)
		expect(events.indexOf('apply')).toBeLessThan(events.indexOf('createDeploy:aaaaaaa'))
	})

	it('a versão certa que só aparece na segunda tentativa não dispara rollback', async () => {
		const { deps, events } = montar({
			versions: [
				{ commit: OUTRO_COMMIT, migrations: 3 },
				{ commit: COMMIT, migrations: 3 },
			],
		})
		expect((await release(deps, opcoes)).status).toBe('ok')
		expect(events.some(e => e.startsWith('rollback'))).toBe(false)
	})
})

describe('release: trava de migration', () => {
	const retida = { applied: { count: 2, lastCreatedAt: 200 }, sql: PERIGOSA }

	it('retida sem aprovação: para, sem aplicar e sem deploy', async () => {
		const { deps, events } = montar(retida)
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'held' })
		expect(resultado.status === 'held' && resultado.approveWith).toMatch(/^0002_nova@[0-9a-f]{8}$/)
		expect(events).toEqual([])
	})

	it('aprovação com o nome errado não libera', async () => {
		const { deps, events } = montar(retida)
		expect((await release(deps, { ...opcoes, approveHold: '0001_extra' })).status).toBe('held')
		expect(events).toEqual([])
	})

	it('só o nome da migration, sem o hash do SQL, não libera', async () => {
		const { deps, events } = montar(retida)
		expect((await release(deps, { ...opcoes, approveHold: '0002_nova' })).status).toBe('held')
		expect(events).toEqual([])
	})

	it('aprovação com o código exato que o release mostrou libera', async () => {
		const codigo = await codigoDe(retida)
		const { deps, events } = montar(retida)
		expect((await release(deps, { ...opcoes, approveHold: codigo })).status).toBe('ok')
		expect(events).toContain('apply')
	})

	it('SQL alterado depois da revisão: a aprovação antiga não vale e o código novo é outro', async () => {
		const codigoRevisado = await codigoDe(retida)
		const alterado = { ...PERIGOSA, '0002_nova': 'ALTER TABLE "a" DROP COLUMN "c";' }
		const { deps, events } = montar({ ...retida, sql: alterado })
		const resultado = await release(deps, { ...opcoes, approveHold: codigoRevisado })
		expect(resultado.status).toBe('held')
		expect(resultado.status === 'held' && resultado.approveWith).not.toBe(codigoRevisado)
		expect(events).toEqual([])
	})

	it('migration que deveria estar aplicada e não consta no banco é divergência, não é ignorada', async () => {
		const { deps, events } = montar({ hashesAusentes: ['0001_extra'] })
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'drift' })
		expect(resultado.status === 'drift' && resultado.reason).toContain('0001_extra')
		expect(events).toEqual([])
	})

	it('divergência: para sem aplicar e sem deploy', async () => {
		const { deps, events } = montar({ applied: { count: 5, lastCreatedAt: 300 } })
		expect(await release(deps, opcoes)).toMatchObject({ status: 'drift' })
		expect(events).toEqual([])
	})

	it('contagem que não bate depois de aplicar: divergência, sem deploy', async () => {
		const { deps, events } = montar({ applied: { count: 2, lastCreatedAt: 200 }, countDepoisDeAplicar: 2 })
		expect(await release(deps, opcoes)).toMatchObject({ status: 'drift' })
		expect(events).not.toContain('createDeploy:aaaaaaa')
	})
})

describe('release: commit que já não é o mais novo', () => {
	it('release de commit velho é pulado: nada aplicado, nenhum deploy (um merge mais novo já está na fila)', async () => {
		const { deps, events } = montar({ latest: false, applied: { count: 2, lastCreatedAt: 200 } })
		expect(await release(deps, opcoes)).toMatchObject({ status: 'stale' })
		expect(events).toEqual([])
	})

	it('o ensaio (dry-run) não se importa: só lê', async () => {
		const { deps } = montar({ latest: false })
		expect((await release(deps, { ...opcoes, dryRun: true })).status).toBe('dry-run')
	})
})

describe('release: CI verde para o commit exato', () => {
	it('sem CI verde para o commit, não aplica nada nem faz deploy (vale também para o clique manual)', async () => {
		const { deps, events } = montar({ ciGreen: false, applied: { count: 2, lastCreatedAt: 200 } })
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'ci-not-green' })
		expect(events).toEqual([])
	})

	it('o ensaio (dry-run) não exige CI: só lê', async () => {
		const { deps } = montar({ ciGreen: false })
		expect((await release(deps, { ...opcoes, dryRun: true })).status).toBe('dry-run')
	})

	it('commit velho é pulado antes de perguntar pelo CI', async () => {
		const { deps } = montar({ latest: false, ciGreen: false })
		expect((await release(deps, opcoes)).status).toBe('stale')
	})
})

describe('release: migration retida liberada e depois uma falha', () => {
	const liberada = { applied: { count: 2, lastCreatedAt: 200 }, sql: PERIGOSA }
	const aprovando = async () => ({ ...opcoes, approveHold: await codigoDe(liberada) })

	it('deploy que falha depois de migration retida aplicada avisa quais foram aplicadas', async () => {
		const { deps } = montar({ ...liberada, statuses: ['build_failed'] })
		expect(await release(deps, await aprovando())).toEqual({
			status: 'deploy-failed',
			deployStatus: 'build_failed',
			appliedHeld: ['0002_nova'],
		})
	})

	it('rollback depois de migration retida aplicada avisa o mesmo', async () => {
		const { deps } = montar({ ...liberada, versions: [{ commit: OUTRO_COMMIT, migrations: 3 }] })
		const resultado = await release(deps, await aprovando())
		expect(resultado).toMatchObject({ status: 'rolled-back', appliedHeld: ['0002_nova'] })
	})

	it('falha ao pedir o deploy depois de migration retida aplicada avisa o mesmo', async () => {
		const { deps } = montar({ ...liberada, createDeployError: new Error('render 500') })
		expect(await release(deps, await aprovando())).toMatchObject({
			status: 'deploy-failed',
			appliedHeld: ['0002_nova'],
		})
	})

	it('só migrations seguras: nenhum aviso (a chave nem aparece)', async () => {
		const { deps } = montar({ applied: { count: 2, lastCreatedAt: 200 }, statuses: ['build_failed'] })
		expect(await release(deps, opcoes)).toEqual({ status: 'deploy-failed', deployStatus: 'build_failed' })
	})
})

describe('release: migration editada depois de aplicada (aviso, não bloqueio)', () => {
	it('o ensaio lista as migrations cujo SQL já não é o que foi aplicado', async () => {
		const { deps } = montar({ editadas: ['0000_base'], applied: { count: 2, lastCreatedAt: 200 } })
		const resultado = await release(deps, { ...opcoes, dryRun: true })
		expect(resultado).toMatchObject({ status: 'dry-run', edited: ['0000_base'] })
	})

	it('não bloqueia: o release segue e o aviso vai no resultado', async () => {
		const { deps } = montar({ editadas: ['0001_extra'] })
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'ok', edited: ['0001_extra'] })
	})

	it('sem edição, a chave nem aparece', async () => {
		const { deps } = montar()
		expect(await release(deps, opcoes)).not.toHaveProperty('edited')
	})
})

describe('release: dry-run', () => {
	it('só mostra o plano, mesmo com migration retida, sem aplicar nem fazer deploy', async () => {
		const { deps, events } = montar({ applied: { count: 2, lastCreatedAt: 200 }, sql: PERIGOSA })
		const resultado = await release(deps, { ...opcoes, dryRun: true })
		expect(resultado).toMatchObject({ status: 'dry-run', pending: [{ tag: '0002_nova', verdict: 'hold' }] })
		expect(events).toEqual([])
	})

	it('também denuncia divergência', async () => {
		const { deps } = montar({ applied: { count: 0, lastCreatedAt: null } })
		expect(await release(deps, { ...opcoes, dryRun: true })).toMatchObject({ status: 'drift' })
	})
})

describe('release: Render instável', () => {
	it('erro passageiro ao acompanhar o deploy não aborta o release', async () => {
		const { deps, events } = montar({ statuses: [new Error('render 503'), 'live'] })
		expect((await release(deps, opcoes)).status).toBe('ok')
		expect(events.some(e => e.startsWith('rollback'))).toBe(false)
	})

	it('Render fora o tempo todo vira tempo esgotado e rollback, sem estourar', async () => {
		const { deps, events } = montar({ statuses: [new Error('render 503')] })
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('tempo')
		expect(events).toContain('rollback:dep-old')
	})

	it('falha ao pedir o deploy, depois da migration aplicada, é reportada em vez de estourar', async () => {
		const { deps, events } = montar({
			applied: { count: 2, lastCreatedAt: 200 },
			createDeployError: new Error('render 429'),
		})
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'deploy-failed' })
		expect(resultado.status === 'deploy-failed' && resultado.deployStatus).toContain('render 429')
		expect(events).toContain('apply')
	})
})

describe('release: deploy e volta atrás', () => {
	it('deploy que falha sozinho: registra e não faz rollback (o Render mantém a versão antiga)', async () => {
		const { deps, events } = montar({ statuses: ['build_failed'] })
		expect(await release(deps, opcoes)).toEqual({ status: 'deploy-failed', deployStatus: 'build_failed' })
		expect(events.some(e => e.startsWith('rollback'))).toBe(false)
	})

	it('commit errado no ar: volta ao deploy anterior', async () => {
		const { deps, events } = montar({ versions: [{ commit: OUTRO_COMMIT, migrations: 3 }] })
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'rolled-back' })
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('commit')
		expect(events).toContain('rollback:dep-old')
	})

	it('banco desatualizado no ar: volta ao deploy anterior', async () => {
		const { deps } = montar({ versions: [{ commit: COMMIT, migrations: 2 }] })
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('migrations')
	})

	it('/health fora: volta ao deploy anterior', async () => {
		const { deps } = montar({ healthy: false })
		expect((await release(deps, opcoes)).status).toBe('rolled-back')
	})

	it('/version que falha (banco fora do ar) vira rollback, não espera para sempre', async () => {
		const { deps } = montar({ versions: [new Error('banco fora')] })
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('banco fora')
	})

	it('tempo esgotado esperando o deploy: volta ao deploy anterior', async () => {
		const { deps, events } = montar({ statuses: ['build_in_progress'] })
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('tempo')
		expect(events).toContain('rollback:dep-old')
	})

	it('tempo esgotado: cancela o deploy que ficou preso ANTES de pedir o rollback', async () => {
		const { deps, events } = montar({ statuses: ['build_in_progress'] })
		await release(deps, opcoes)
		expect(events.indexOf('cancel:dep-new')).toBeGreaterThanOrEqual(0)
		expect(events.indexOf('cancel:dep-new')).toBeLessThan(events.indexOf('rollback:dep-old'))
	})

	it('tempo esgotado SEM deploy anterior: ainda cancela o deploy preso antes de desistir', async () => {
		const { deps, events } = montar({ statuses: ['build_in_progress'], previous: null })
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'rollback-failed' })
		expect(events).toContain('cancel:dep-new')
	})

	it('se o cancelamento falhar, o rollback segue assim mesmo', async () => {
		const { deps, events } = montar({ statuses: ['build_in_progress'], cancelError: new Error('render 409') })
		expect((await release(deps, opcoes)).status).toBe('rolled-back')
		expect(events).toContain('rollback:dep-old')
	})

	it('versão errada com o deploy já no ar: volta atrás sem cancelar nada', async () => {
		const { deps, events } = montar({ versions: [{ commit: OUTRO_COMMIT, migrations: 3 }] })
		await release(deps, opcoes)
		expect(events.some(e => e.startsWith('cancel'))).toBe(false)
	})

	it('status desconhecido do Render conta como em andamento até esgotar o tempo', async () => {
		const { deps } = montar({ statuses: ['status_novo_do_render' as DeployStatus] })
		expect((await release(deps, opcoes)).status).toBe('rolled-back')
	})

	it('sem deploy anterior não há para onde voltar', async () => {
		const { deps } = montar({ previous: null, versions: [{ commit: OUTRO_COMMIT, migrations: 3 }] })
		expect(await release(deps, opcoes)).toMatchObject({ status: 'rollback-failed' })
	})

	it('rollback que não fica no ar é reportado', async () => {
		const { deps } = montar({
			versions: [{ commit: OUTRO_COMMIT, migrations: 3 }],
			rollbackStatuses: ['update_failed'],
		})
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rollback-failed' && resultado.reason).toContain('update_failed')
	})
})
