import { describe, expect, it } from 'bun:test'
import type { ReleaseResult } from './release'
import { exitCode, summarize, summarizeError } from './summary'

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

describe('summarize: casos novos', () => {
	it('release de commit velho é pulado, e o texto diz por quê', () => {
		const texto = summarize({ status: 'stale', reason: 'a ponta da main é outra' }, COMMIT)
		expect(texto).toContain('pulado')
		expect(texto).toContain('mais novo')
		expect(texto).toContain('Nada foi aplicado')
	})

	it('erro inesperado vira resumo, sem esconder a mensagem', () => {
		const texto = summarizeError('render 503 em GET /deploys')
		expect(texto).toContain('Release falhou')
		expect(texto).toContain('render 503 em GET /deploys')
	})
})

describe('exitCode', () => {
	it('0 para ok e dry-run, 1 para todo o resto', () => {
		const resultados: ReleaseResult[] = [
			{ status: 'ok', migrated: [], deployId: 'd' },
			{ status: 'dry-run', pending: [] },
			{ status: 'stale', reason: 'r' },
			{ status: 'held', pending: [], approveWith: 'x' },
			{ status: 'drift', reason: 'r' },
			{ status: 'deploy-failed', deployStatus: 'build_failed' },
			{ status: 'rolled-back', reason: 'r' },
			{ status: 'rollback-failed', reason: 'r' },
		]
		expect(resultados.map(exitCode)).toEqual([0, 0, 0, 1, 1, 1, 1, 1])
	})
})

describe('summarize: migration retida já aplicada', () => {
	it('deploy que falhou NÃO garante que a versão anterior funciona quando houve migration retida', () => {
		const texto = summarize(
			{ status: 'deploy-failed', deployStatus: 'build_failed', appliedHeld: ['0064_apaga_coluna'] },
			COMMIT,
		)
		expect(texto).toContain('0064_apaga_coluna')
		expect(texto).toContain('urgente')
		expect(texto).not.toContain('continua funcionando')
	})

	it('sem migration retida, o texto tranquilizador continua valendo', () => {
		expect(summarize({ status: 'deploy-failed', deployStatus: 'build_failed' }, COMMIT)).toContain(
			'continua funcionando',
		)
	})

	it('rollback com migration retida aplicada também alerta', () => {
		const texto = summarize(
			{ status: 'rolled-back', reason: 'commit errado', appliedHeld: ['0064_x'] },
			COMMIT,
		)
		expect(texto).toContain('0064_x')
		expect(texto).toContain('urgente')
	})

	it('rollback que falhou com migration retida aplicada também alerta', () => {
		const texto = summarize({ status: 'rollback-failed', reason: 'r', appliedHeld: ['0064_x'] }, COMMIT)
		expect(texto).toContain('urgente')
	})
})

describe('summarize: CI não verde', () => {
	it('explica a recusa e sai com código de erro', () => {
		const resultado = { status: 'ci-not-green' as const, reason: 'o CI do commit abcdef1 não terminou verde' }
		const texto = summarize(resultado, COMMIT)
		expect(texto).toContain('recusado')
		expect(texto).toContain('Nada foi aplicado')
		expect(exitCode(resultado)).toBe(1)
	})
})

describe('summarize: sem promessa que não dá para cumprir', () => {
	it('o texto tranquilizador diz que vale para esta execução e lembra o release interrompido', () => {
		const texto = summarize({ status: 'deploy-failed', deployStatus: 'build_failed' }, COMMIT)
		expect(texto).toContain('Nesta execução')
		expect(texto).toContain('continua funcionando')
		expect(texto).toContain('interrompido')
	})
})

describe('summarize: migrations editadas depois de aplicadas', () => {
	it('o aviso aparece no ensaio, no release ok e no retido, sem virar erro', () => {
		const dry = summarize({ status: 'dry-run', pending: [], edited: ['0010_x'] }, COMMIT)
		const ok = summarize({ status: 'ok', migrated: [], deployId: 'd', edited: ['0010_x'] }, COMMIT)
		const held = summarize(
			{ status: 'held', pending: [pendente], approveWith: '0064_nova', edited: ['0010_x'] },
			COMMIT,
		)
		for (const texto of [dry, ok, held]) {
			expect(texto).toContain('alteradas depois de aplicadas')
			expect(texto).toContain('0010_x')
		}
		expect(exitCode({ status: 'ok', migrated: [], deployId: 'd', edited: ['0010_x'] })).toBe(0)
	})

	it('sem edição, nenhum aviso', () => {
		expect(summarize({ status: 'ok', migrated: [], deployId: 'd' }, COMMIT)).not.toContain('alteradas')
	})
})
