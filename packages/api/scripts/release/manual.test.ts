import { describe, expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import {
	type ManualResult,
	manualExitCode,
	manualMigrate,
	parseManualConfig,
	summarizeManual,
} from './manual'
import type { Journal } from './pending'
import { approvalCode, type Database, type Files } from './release'

const sha = (sql: string) => createHash('sha256').update(sql).digest('hex')

const BASE = { tag: '0000_base', when: 100, sql: 'CREATE TABLE "a" ("id" uuid);' }
const EXTRA = { tag: '0001_extra', when: 200, sql: 'ALTER TABLE "a" ADD COLUMN "b" text;' }
const SEGURA = { tag: '0002_segura', when: 300, sql: 'ALTER TABLE "a" ADD COLUMN "c" text;' }
const SEGURA_2 = { tag: '0003_segura', when: 400, sql: 'ALTER TABLE "a" ADD COLUMN "d" text;' }
const CHECK = {
	tag: '0003_check',
	when: 400,
	sql: 'ALTER TABLE "a" ADD CONSTRAINT "c_ok" CHECK ("c" <> \'\');',
}
const DROP = { tag: '0002_drop', when: 300, sql: 'ALTER TABLE "a" DROP COLUMN "b";' }

type Migration = { tag: string; when: number; sql: string }
type Row = { createdAt: number; hash: string }

/** Banco de mentira: guarda as linhas de `drizzle.__drizzle_migrations`; `apply` faz o que o migrator faz. */
function montar(
	journalEntries: Migration[],
	rowsIniciais: Row[],
	opcoes: { aplicarComo?: (pendentes: Migration[]) => Row[] } = {},
) {
	let rows = [...rowsIniciais]
	let applies = 0
	const journal: Journal = { entries: journalEntries.map((m, idx) => ({ idx, when: m.when, tag: m.tag })) }
	const files: Files = {
		journal: () => journal,
		migrationSql: tag => journalEntries.find(m => m.tag === tag)?.sql ?? '',
	}
	const database: Database = {
		applied: async () => ({
			count: rows.length,
			lastCreatedAt: rows.length ? Math.max(...rows.map(r => r.createdAt)) : null,
		}),
		appliedHashes: async () => [...rows].sort((a, b) => a.createdAt - b.createdAt),
		apply: async () => {
			applies++
			const ultimo = Math.max(...rows.map(r => r.createdAt))
			const pendentes = journalEntries.filter(m => m.when > ultimo)
			rows = [
				...rows,
				...(opcoes.aplicarComo?.(pendentes) ?? pendentes.map(m => ({ createdAt: m.when, hash: sha(m.sql) }))),
			]
		},
	}
	const log: string[] = []
	return { deps: { database, files, log: (l: string) => log.push(l) }, applies: () => applies, log }
}

const linha = (m: Migration): Row => ({ createdAt: m.when, hash: sha(m.sql) })

describe('migração à mão: o que aplica', () => {
	it('pendentes que só acrescentam: aplica, e confere nome, created_at e hash de cada uma depois', async () => {
		const c = montar([BASE, EXTRA, SEGURA, SEGURA_2], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(c.applies()).toBe(1)
		expect(r).toMatchObject({
			status: 'applied',
			migrated: [
				{ tag: '0002_segura', createdAt: 300 },
				{ tag: '0003_segura', createdAt: 400 },
			],
		})
	})

	it('nada pendente: não aplica nada e diz que está em dia', async () => {
		const c = montar([BASE, EXTRA], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(c.applies()).toBe(0)
		expect(r.status).toBe('up-to-date')
	})

	it('DRY_RUN só mostra o plano, com o veredito de cada pendente', async () => {
		const c = montar([BASE, EXTRA, SEGURA, CHECK], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: true })
		expect(c.applies()).toBe(0)
		expect(r).toMatchObject({
			status: 'dry-run',
			pending: [
				{ tag: '0002_segura', verdict: 'auto' },
				{ tag: '0003_check', verdict: 'hold' },
			],
		})
	})
})

describe('migração à mão: onde para sem aplicar nada', () => {
	it.each([
		['DROP COLUMN', DROP],
		['CHECK em tabela que já existia (a API velha pode ter escrita recusada)', CHECK],
	])('%s: retida, espera o Gabriel', async (_, retida) => {
		const c = montar([BASE, EXTRA, retida], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(c.applies()).toBe(0)
		expect(r.status).toBe('held')
		expect(summarizeManual(r)).toContain(retida.tag)
	})

	it('uma retida no meio de pendentes seguras segura todas (o migrator aplica todas de uma vez)', async () => {
		const c = montar([BASE, EXTRA, SEGURA, CHECK], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(c.applies()).toBe(0)
		expect(r).toMatchObject({ status: 'held', held: ['0003_check'] })
	})

	it('migration em produção que o journal não tem (de outra PR), mesmo com a contagem batendo: para', async () => {
		// produção tem 3 linhas, e o journal desta branch também tem 3 até a última aplicada: a contagem não acusaria
		const outraPr = { createdAt: 250, hash: sha('ALTER TABLE "a" ADD COLUMN "x" text;') }
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA), outraPr])
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(c.applies()).toBe(0)
		expect(r).toMatchObject({ status: 'unknown', createdAt: [250] })
	})

	it('migration do journal que pela data já deveria estar aplicada e não está (when fora de ordem): deriva', async () => {
		const foraDeOrdem = { tag: '0003_fora_de_ordem', when: 250, sql: 'ALTER TABLE "a" ADD COLUMN "e" text;' }
		const c = montar([BASE, EXTRA, SEGURA, foraDeOrdem], [linha(BASE), linha(EXTRA), linha(SEGURA)])
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(c.applies()).toBe(0)
		expect(r.status).toBe('drift')
		expect(summarizeManual(r)).toContain('0003_fora_de_ordem')
	})

	it('banco sem nenhuma migration registrada: deriva, não "aplica tudo"', async () => {
		const c = montar([BASE, EXTRA], [])
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(c.applies()).toBe(0)
		expect(r.status).toBe('drift')
	})

	it('depois de aplicar, a linha gravada não é a do arquivo (outro hash): deriva', async () => {
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA)], {
			aplicarComo: pendentes => pendentes.map(m => ({ createdAt: m.when, hash: 'outro' })),
		})
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(r.status).toBe('drift')
		expect(summarizeManual(r)).toContain('0002_segura')
		// o apply já rodou: dizer "nada foi aplicado" mandaria a pessoa embora com o banco mudado
		expect(summarizeManual(r)).not.toContain('Nada foi aplicado')
	})

	it('depois de aplicar, a contagem não é a do journal: deriva, sem dizer que nada foi aplicado', async () => {
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA)], { aplicarComo: () => [] })
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(r.status).toBe('drift')
		expect(summarizeManual(r)).not.toContain('Nada foi aplicado')
	})
})

describe('migração à mão: retida com o código do Gabriel (APPROVE_HOLD)', () => {
	const noAr = [linha(BASE), linha(EXTRA)]

	/** O código que a parada mostra para estas pendentes. */
	async function codigoDe(journal: Migration[]): Promise<string> {
		const r = await manualMigrate(montar(journal, noAr).deps, { dryRun: false })
		if (r.status !== 'held') throw new Error('o cenário deveria ficar retido')
		return r.approveWith
	}

	it('sem o código: para, e mostra o mesmo código que o release mostraria', async () => {
		const c = montar([BASE, EXTRA, SEGURA, CHECK], noAr)
		const r = await manualMigrate(c.deps, { dryRun: false })
		expect(c.applies()).toBe(0)
		if (r.status !== 'held') throw new Error(`parou como ${r.status}`)
		expect(r.approveWith).toMatch(/^0003_check@[0-9a-f]{8}$/)
		expect(r.approveWith).toBe(approvalCode(r.pending, c.deps.files))
		expect(summarizeManual(r)).toContain(`APPROVE_HOLD='${r.approveWith}'`)
	})

	it.each([
		['só o nome, sem o hash', () => '0003_check'],
		['o nome com outro hash', () => '0003_check@00000000'],
		['o hash certo com outro nome', (certo: string) => certo.replace('0003_check', '0002_segura')],
		['o código certo com sobra', (certo: string) => `${certo}0`],
	])('%s: para sem aplicar nada', async (_, codigo) => {
		const journal = [BASE, EXTRA, SEGURA, CHECK]
		const c = montar(journal, noAr)
		const r = await manualMigrate(c.deps, { dryRun: false, approveHold: codigo(await codigoDe(journal)) })
		expect(c.applies()).toBe(0)
		expect(r.status).toBe('held')
		expect(manualExitCode(r)).toBe(1)
	})

	it.each([
		['da retida', [BASE, EXTRA, SEGURA, { ...CHECK, sql: 'ALTER TABLE "a" DROP COLUMN "b";' }]],
		['de outra pendente, que passa sozinha', [BASE, EXTRA, { ...SEGURA, sql: `${SEGURA.sql} ` }, CHECK]],
	])('o SQL %s mudou depois do código: o ok antigo não vale, e o código novo é outro', async (_, mudado) => {
		const revisado = await codigoDe([BASE, EXTRA, SEGURA, CHECK])
		const c = montar(mudado, noAr)
		const r = await manualMigrate(c.deps, { dryRun: false, approveHold: revisado })
		expect(c.applies()).toBe(0)
		if (r.status !== 'held') throw new Error(`parou como ${r.status}`)
		expect(r.approveWith).not.toBe(revisado)
	})

	it('o código certo: aplica todas e confere a migration da PR', async () => {
		const journal = [BASE, EXTRA, SEGURA, CHECK]
		const c = montar(journal, noAr)
		const r = await manualMigrate(c.deps, {
			dryRun: false,
			approveHold: await codigoDe(journal),
			expect: '0003_check',
		})
		expect(c.applies()).toBe(1)
		expect(r).toMatchObject({
			status: 'applied',
			migrated: [{ tag: '0002_segura' }, { tag: '0003_check' }],
			expected: { tag: '0003_check', state: 'applied' },
		})
		expect(manualExitCode(r)).toBe(0)
	})

	it('o código certo não dispensa o EXPECT_MIGRATION: aplicada a retida, nome errado sai 1', async () => {
		const journal = [BASE, EXTRA, CHECK]
		const c = montar(journal, noAr)
		const r = await manualMigrate(c.deps, {
			dryRun: false,
			approveHold: await codigoDe(journal),
			expect: '0099_nao_existe',
		})
		expect(r.status).toBe('applied')
		expect(manualExitCode(r)).toBe(1)
	})

	it('o SQL muda entre a conferência do código e o apply (o drizzle relê o arquivo): deriva, não saída 0', async () => {
		const retida = { ...CHECK }
		const journal = [BASE, EXTRA, retida]
		const approveHold = await codigoDe(journal)
		const c = montar(journal, noAr, {
			aplicarComo: () => {
				retida.sql = DROP.sql
				return [linha(retida)]
			},
		})
		const r = await manualMigrate(c.deps, { dryRun: false, approveHold, expect: '0003_check' })
		expect(r.status).toBe('drift')
		expect(manualExitCode(r)).toBe(1)
		expect(summarizeManual(r)).toContain('0003_check')
	})

	it('DRY_RUN com o código certo: não aplica, e mostra o código', async () => {
		const journal = [BASE, EXTRA, SEGURA, CHECK]
		const codigo = await codigoDe(journal)
		const c = montar(journal, noAr)
		const r = await manualMigrate(c.deps, { dryRun: true, approveHold: codigo, expect: '0003_check' })
		expect(c.applies()).toBe(0)
		expect(r.status).toBe('dry-run')
		expect(manualExitCode(r)).toBe(1)
		expect(summarizeManual(r)).toContain(`APPROVE_HOLD='${codigo}'`)
	})

	it('DRY_RUN sem retida não mostra código nenhum', async () => {
		const c = montar([BASE, EXTRA, SEGURA], noAr)
		const r = await manualMigrate(c.deps, { dryRun: true })
		expect(summarizeManual(r)).not.toContain('APPROVE_HOLD')
	})

	it('o código certo não passa por cima de migration desconhecida, deriva nem hash errado depois de aplicar', async () => {
		const journal = [BASE, EXTRA, CHECK]
		const approveHold = await codigoDe(journal)
		const outraPr = { createdAt: 250, hash: 'x' }

		const desconhecida = montar(journal, [...noAr, outraPr])
		expect((await manualMigrate(desconhecida.deps, { dryRun: false, approveHold })).status).toBe('unknown')
		expect(desconhecida.applies()).toBe(0)

		const deriva = montar(journal, [linha(EXTRA)])
		expect((await manualMigrate(deriva.deps, { dryRun: false, approveHold })).status).toBe('drift')
		expect(deriva.applies()).toBe(0)

		const outroHash = montar(journal, noAr, {
			aplicarComo: pendentes => pendentes.map(m => ({ createdAt: m.when, hash: 'outro' })),
		})
		expect((await manualMigrate(outroHash.deps, { dryRun: false, approveHold })).status).toBe('drift')
		expect(outroHash.applies()).toBe(1)
	})
})

describe('migração à mão: a migration da PR (EXPECT_MIGRATION)', () => {
	it('aplicada agora, com o mesmo created_at e o mesmo hash do journal: confere', async () => {
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: false, expect: '0002_segura' })
		expect(r).toMatchObject({ expected: { tag: '0002_segura', createdAt: 300, state: 'applied' } })
		expect(manualExitCode(r)).toBe(0)
		expect(summarizeManual(r)).toContain('`0002_segura` (created_at 300) está aplicada em produção')
	})

	it('já estava aplicada (rodada anterior): confere do mesmo jeito', async () => {
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA), linha(SEGURA)])
		const r = await manualMigrate(c.deps, { dryRun: false, expect: '0002_segura' })
		expect(r.status).toBe('up-to-date')
		expect(manualExitCode(r)).toBe(0)
	})

	it('aplicada com outro SQL (a PR mudou a migration depois): não confere, saída 1', async () => {
		const antiga = { createdAt: 300, hash: sha('ALTER TABLE "a" ADD COLUMN "c" integer;') }
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA), antiga])
		const r = await manualMigrate(c.deps, { dryRun: false, expect: '0002_segura' })
		expect(r).toMatchObject({ expected: { tag: '0002_segura', state: 'edited' } })
		expect(manualExitCode(r)).toBe(1)
	})

	it('nome que o journal não tem: saída 1, para ninguém mesclar achando que conferiu', async () => {
		const c = montar([BASE, EXTRA], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: false, expect: '0099_nao_existe' })
		expect(r).toMatchObject({ expected: { state: 'not-in-journal' } })
		expect(manualExitCode(r)).toBe(1)
	})

	it('no DRY_RUN, ainda pendente: saída 1 e "pendente: rode sem DRY_RUN" (a saída 0 é o sinal para mesclar)', async () => {
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: true, expect: '0002_segura' })
		expect(r).toMatchObject({ status: 'dry-run', expected: { state: 'pending' } })
		expect(manualExitCode(r)).toBe(1)
		expect(summarizeManual(r)).toContain('pendente: rode sem DRY_RUN')
	})

	it('no DRY_RUN, já aplicada com o created_at e o hash do journal: saída 0', async () => {
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA), linha(SEGURA)])
		const r = await manualMigrate(c.deps, { dryRun: true, expect: '0002_segura' })
		expect(r).toMatchObject({ status: 'dry-run', expected: { state: 'applied' } })
		expect(manualExitCode(r)).toBe(0)
	})

	it('sem EXPECT_MIGRATION, o DRY_RUN é só o plano: saída 0 com pendente', async () => {
		const c = montar([BASE, EXTRA, SEGURA], [linha(BASE), linha(EXTRA)])
		const r = await manualMigrate(c.deps, { dryRun: true })
		expect(manualExitCode(r)).toBe(0)
	})
})

describe('migração à mão: saída', () => {
	const casos: [ManualResult['status'], 0 | 1][] = [
		['applied', 0],
		['up-to-date', 0],
		['dry-run', 0],
		['held', 1],
		['drift', 1],
		['unknown', 1],
	]
	it.each(casos)('%s sai com %d', async (status, codigo) => {
		const r = { status } as ManualResult
		expect(manualExitCode(r)).toBe(codigo)
	})
})

describe('migração à mão: configuração', () => {
	const ca = '/tmp/supabase-ca.crt'
	const url = `postgres://postgres.abc:pw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=${ca}`
	const existe = (p: string) => p === ca

	it('lê só RELEASE_DATABASE_URL, DRY_RUN, EXPECT_MIGRATION e APPROVE_HOLD', () => {
		expect(
			parseManualConfig(
				{
					RELEASE_DATABASE_URL: url,
					DRY_RUN: 'true',
					EXPECT_MIGRATION: ' 0075_x ',
					APPROVE_HOLD: ' 0075_x@a1b2c3d4 ',
				},
				existe,
			),
		).toEqual({ databaseUrl: url, dryRun: true, expect: '0075_x', approveHold: '0075_x@a1b2c3d4' })
	})

	it('APPROVE_HOLD vazio é o mesmo que não ter código', () => {
		expect(
			parseManualConfig({ RELEASE_DATABASE_URL: url, APPROVE_HOLD: ' ' }, existe).approveHold,
		).toBeUndefined()
	})

	it.each(['1', 'TRUE', 'yes', 'true '])('DRY_RUN=%p: recusa, em vez de aplicar de verdade', valor => {
		expect(() => parseManualConfig({ RELEASE_DATABASE_URL: url, DRY_RUN: valor }, existe)).toThrow('DRY_RUN')
	})

	it.each([undefined, '', 'false'])('DRY_RUN=%p: não é ensaio', valor => {
		expect(parseManualConfig({ RELEASE_DATABASE_URL: url, DRY_RUN: valor }, existe).dryRun).toBe(false)
	})

	it('nunca cai no DATABASE_URL (o .env da raiz é o remoto)', () => {
		expect(() => parseManualConfig({ DATABASE_URL: url }, existe)).toThrow('RELEASE_DATABASE_URL')
	})

	it('recusa banco local e URL sem a verificação do certificado', () => {
		expect(() =>
			parseManualConfig({ RELEASE_DATABASE_URL: 'postgres://u:p@127.0.0.1:5437/postgres' }, existe),
		).toThrow('local')
		expect(() =>
			parseManualConfig({ RELEASE_DATABASE_URL: url.replace('verify-full', 'require') }, existe),
		).toThrow('verify-full')
	})
})
