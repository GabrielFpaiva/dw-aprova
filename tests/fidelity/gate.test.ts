import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseConfig } from '../../scripts/fidelity/config'
import {
	groupPendencies,
	isFailing,
	parseArgs,
	resolveItemPass,
	selectForGroup,
} from '../../scripts/fidelity/gate'

describe('config', () => {
	test('resolve caminhos contra a raiz e aplica os defaults', () => {
		const c = parseConfig(
			JSON.stringify({ pen: 'design/x.pen', storybook: { build: ['bun', 'x', 'storybook', 'build'] } }),
			'/repo',
		)
		expect(c.pen).toBe('/repo/design/x.pen')
		expect(c.targetsDir).toBe('/repo/design/telas')
		expect(c.outDir).toBe('/repo/design/fidelity')
		expect(c.catalogSelector).toBe('[data-slot]')
		expect(c.groups).toEqual({})
	})

	test('catalogSelector null desliga a auditoria de DOM, e não volta ao default', () => {
		const c = parseConfig(
			JSON.stringify({ pen: 'x.pen', catalogSelector: null, storybook: { build: ['b'] } }),
			'/r',
		)
		expect(c.catalogSelector).toBeNull()
	})

	test('sem pen ou sem build do storybook é erro com nome, não default silencioso', () => {
		expect(() => parseConfig(JSON.stringify({ storybook: { build: ['b'] } }), '/r')).toThrow('"pen"')
		expect(() => parseConfig(JSON.stringify({ pen: 'x.pen' }), '/r')).toThrow('storybook.build')
	})
})

describe('gate', () => {
	test('sem alvo é VERMELHO, igual a reprovado e a erro', () => {
		expect(isFailing({ passing: null, status: 'no-target' })).toBe(true)
		expect(isFailing({ passing: null, status: 'error' })).toBe(true)
		expect(isFailing({ passing: false, status: 'scored' })).toBe(true)
		expect(isFailing({ passing: true, status: 'scored' })).toBe(false)
	})

	test('congelamento só decide passing', () => {
		expect(resolveItemPass(undefined, false)).toEqual({ passing: false })
		expect(resolveItemPass({ why: 'x' }, false)).toEqual({ passing: true, frozen: true, frozenWhy: 'x' })
	})

	test('grupo recorta telas pelo nó e mantém todo componente', () => {
		const items = [
			{ pen: 'A', kind: 'screens' as const },
			{ pen: 'B', kind: 'screens' as const },
			{ pen: 'C', kind: 'components' as const },
		]
		expect(selectForGroup(items, [{ node: 'A', label: 'a' }]).map(i => i.pen)).toEqual(['A', 'C'])
	})

	test('tela do grupo sem story e sem alvo vira pendência nomeada; componente não mede tela', () => {
		const dir = mkdtempSync(join(tmpdir(), 'fidelity-gate-'))
		try {
			writeFileSync(join(dir, 'A.png'), '')
			const screens = [
				{ node: 'A', label: 'A01' },
				{ node: 'B', label: 'A02' },
			]
			const found = groupPendencies(
				screens,
				[
					{ pen: 'A', kind: 'screens' },
					{ pen: 'B', kind: 'components' },
				],
				{ targetsDir: dir },
			)
			expect(found).toHaveLength(2)
			expect(found[0]).toContain('B (A02) — nenhuma story')
			expect(found[1]).toContain('B (A02) — sem alvo')
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})

	test('args', () => {
		expect(parseArgs(['--group', 'admin', '--skip-build'])).toEqual({ group: 'admin', skipBuild: true })
		expect(parseArgs(['--pen', 'MiSwS'])).toEqual({ pen: 'MiSwS', skipBuild: false })
	})
})
