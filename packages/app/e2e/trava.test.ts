import { afterEach, describe, expect, it } from 'bun:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * A trava do 5437 que o `rodar.ts` toma não pode ficar presa: um agente encerrado por tempo (SIGTERM) ou pelo Ctrl+C
 * (SIGINT) deixaria todos os outros esperando para sempre (review da #285). O teste usa uma trava e um comando de
 * mentira, por variável, e nunca a trava de verdade.
 */
const pastas: string[] = []
afterEach(() => {
	for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

async function rodarAteTomar() {
	const pasta = mkdtempSync(join(tmpdir(), 'trava-e2e-'))
	pastas.push(pasta)
	const trava = join(pasta, 'lock')
	const processo = Bun.spawn(['bun', join(import.meta.dir, 'rodar.ts')], {
		env: { ...process.env, APP_E2E_TRAVA: trava, APP_E2E_COMANDO: JSON.stringify(['sleep', '30']) },
		stdout: 'ignore',
		stderr: 'ignore',
	})
	for (let i = 0; i < 100 && !existsSync(trava); i++) await Bun.sleep(50)
	expect(existsSync(trava)).toBe(true)
	return { processo, trava }
}

describe('rodar.ts solta a trava do 5437', () => {
	for (const sinal of ['SIGTERM', 'SIGINT'] as const)
		it(`no ${sinal}`, async () => {
			const { processo, trava } = await rodarAteTomar()
			processo.kill(sinal)
			await processo.exited
			expect(existsSync(trava)).toBe(false)
		})

	it('no fim normal do comando', async () => {
		const pasta = mkdtempSync(join(tmpdir(), 'trava-e2e-'))
		pastas.push(pasta)
		const trava = join(pasta, 'lock')
		const processo = Bun.spawn(['bun', join(import.meta.dir, 'rodar.ts')], {
			env: { ...process.env, APP_E2E_TRAVA: trava, APP_E2E_COMANDO: JSON.stringify(['true']) },
			stdout: 'ignore',
			stderr: 'ignore',
		})
		expect(await processo.exited).toBe(0)
		expect(existsSync(trava)).toBe(false)
	})

	/** A rodada que não termina (o e2e preso 18 minutos de 20/10) não segura a fila: no prazo, o comando morre e a trava sai. */
	it('no fim do prazo, com o comando ainda rodando', async () => {
		const pasta = mkdtempSync(join(tmpdir(), 'trava-e2e-'))
		pastas.push(pasta)
		const trava = join(pasta, 'lock')
		const inicio = performance.now()
		const processo = Bun.spawn(['bun', join(import.meta.dir, 'rodar.ts')], {
			env: {
				...process.env,
				APP_E2E_TRAVA: trava,
				APP_E2E_COMANDO: JSON.stringify(['sleep', '30']),
				APP_E2E_PRAZO_MS: '500',
			},
			stdout: 'ignore',
			stderr: 'ignore',
		})
		expect(await processo.exited).not.toBe(0)
		expect(performance.now() - inicio).toBeLessThan(10_000)
		expect(existsSync(trava)).toBe(false)
	})
})
