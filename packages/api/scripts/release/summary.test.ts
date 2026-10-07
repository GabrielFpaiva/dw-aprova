import { describe, expect, it } from 'bun:test'
import type { ReleaseResult } from './release'
import { exitCode, summarize } from './summary'

const COMMIT = 'abcdef1234567890abcdef1234567890abcdef12'
const pendente = { tag: '0064_nova', verdict: 'hold' as const, reasons: ['apaga objeto: DROP TABLE "a"'] }

describe('summarize', () => {
	it('release ok lista as migrations aplicadas e o commit curto', () => {
		const texto = summarize({ status: 'ok', migrated: ['0064_nova'], deployId: 'dep-9' }, COMMIT)
		expect(texto).toContain('Release concluído')
		expect(texto).toContain('abcdef1')
		expect(texto).toContain('0064_nova')
	})

	it('release ok sem migration diz que não havia pendente', () => {
		expect(summarize({ status: 'ok', migrated: [], deployId: 'dep-9' }, COMMIT)).toContain(
			'Nenhuma migration pendente',
		)
	})

	it('retida mostra a tabela e o nome exato a digitar em approve_hold', () => {
		const texto = summarize({ status: 'held', pending: [pendente], approveWith: '0064_nova' }, COMMIT)
		expect(texto).toContain('espera o ok')
		expect(texto).toContain('approve_hold')
		expect(texto).toContain('`0064_nova`')
		expect(texto).toContain('Nada foi aplicado')
	})

	it('motivo com barra vertical não quebra a tabela', () => {
		const texto = summarize(
			{ status: 'dry-run', pending: [{ tag: '0064_x', verdict: 'hold', reasons: ['a | b\nc'] }] },
			COMMIT,
		)
		expect(texto).toContain('a \\| b c')
	})

	it('dry-run avisa que nada foi aplicado', () => {
		expect(summarize({ status: 'dry-run', pending: [] }, COMMIT)).toContain('nada foi aplicado')
	})

	it('divergência, deploy falho e rollback têm texto próprio', () => {
		expect(summarize({ status: 'drift', reason: 'prod à frente' }, COMMIT)).toContain('divergem')
		expect(summarize({ status: 'deploy-failed', deployStatus: 'build_failed' }, COMMIT)).toContain(
			'build_failed',
		)
		expect(summarize({ status: 'rolled-back', reason: 'commit errado' }, COMMIT)).toContain('voltou')
		expect(summarize({ status: 'rollback-failed', reason: 'sem deploy anterior' }, COMMIT)).toContain(
			'Atenção',
		)
	})
})

describe('exitCode', () => {
	it('0 para ok e dry-run, 1 para todo o resto', () => {
		const resultados: ReleaseResult[] = [
			{ status: 'ok', migrated: [], deployId: 'd' },
			{ status: 'dry-run', pending: [] },
			{ status: 'held', pending: [], approveWith: 'x' },
			{ status: 'drift', reason: 'r' },
			{ status: 'deploy-failed', deployStatus: 'build_failed' },
			{ status: 'rolled-back', reason: 'r' },
			{ status: 'rollback-failed', reason: 'r' },
		]
		expect(resultados.map(exitCode)).toEqual([0, 0, 1, 1, 1, 1, 1])
	})
})
