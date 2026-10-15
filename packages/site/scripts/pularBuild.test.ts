import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const SCRIPT = join(import.meta.dir, 'pular-build.sh')
const PULA = 0
const CONSTROI = 1

let repo: string

function git(...args: string[]) {
	const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8' })
	if (r.status !== 0) throw new Error(r.stderr)
	return r.stdout.trim()
}

function commitar(arquivos: Record<string, string>) {
	for (const [caminho, conteudo] of Object.entries(arquivos)) {
		mkdirSync(dirname(join(repo, caminho)), { recursive: true })
		writeFileSync(join(repo, caminho), conteudo)
	}
	git('add', '-A')
	git('commit', '-qm', 'x')
	return git('rev-parse', 'HEAD')
}

function rodar(anterior?: string) {
	const env = { ...process.env }
	delete env.VERCEL_GIT_PREVIOUS_SHA
	if (anterior !== undefined) env.VERCEL_GIT_PREVIOUS_SHA = anterior
	return spawnSync('bash', [SCRIPT], { cwd: join(repo, 'packages/site'), env }).status
}

beforeEach(() => {
	repo = mkdtempSync(join(tmpdir(), 'pular-build-'))
	git('init', '-q')
	git('config', 'user.email', 't@t')
	git('config', 'user.name', 't')
	commitar({
		'package.json': '{}',
		'packages/site/app/page.tsx': "import { Dinheiro } from '../../api/src/shared/objects/Dinheiro'",
		'packages/api/src/shared/objects/Dinheiro.ts': 'export const Dinheiro = 1',
		'packages/api/src/lead/Lead.ts': 'export const Lead = 1',
	})
})

afterEach(() => rmSync(repo, { recursive: true, force: true }))

describe('pular-build.sh', () => {
	test('sem deploy anterior, constrói', () => {
		commitar({ 'packages/api/src/lead/Lead.ts': 'export const Lead = 2' })
		expect(rodar()).toBe(CONSTROI)
	})

	test('deploy anterior fora do clone, constrói', () => {
		commitar({ 'packages/api/src/lead/Lead.ts': 'export const Lead = 2' })
		expect(rodar('0'.repeat(40))).toBe(CONSTROI)
	})

	test('mudança só na API que o site não importa, pula', () => {
		const anterior = git('rev-parse', 'HEAD')
		commitar({ 'packages/api/src/lead/Lead.ts': 'export const Lead = 2', 'docs/x.md': 'x' })
		expect(rodar(anterior)).toBe(PULA)
	})

	test('vários commits: um deles mexe no site, constrói', () => {
		const anterior = git('rev-parse', 'HEAD')
		commitar({ 'packages/site/app/page.tsx': '// mudou' })
		commitar({ 'packages/api/src/lead/Lead.ts': 'export const Lead = 2' })
		expect(rodar(anterior)).toBe(CONSTROI)
	})

	test('mudança num arquivo da API que o site importa, constrói', () => {
		const anterior = git('rev-parse', 'HEAD')
		commitar({ 'packages/api/src/shared/objects/Dinheiro.ts': 'export const Dinheiro = 2' })
		expect(rodar(anterior)).toBe(CONSTROI)
	})

	test('mudança na raiz do repositório, constrói', () => {
		const anterior = git('rev-parse', 'HEAD')
		commitar({ 'package.json': '{"x":1}' })
		expect(rodar(anterior)).toBe(CONSTROI)
	})

	test('mesmo commit do deploy anterior (redeploy), constrói', () => {
		expect(rodar(git('rev-parse', 'HEAD'))).toBe(CONSTROI)
	})
})
