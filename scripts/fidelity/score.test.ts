import { afterAll, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { computeScore } from './score'

const pasta = mkdtempSync(join(tmpdir(), 'fidelity-score-'))
afterAll(() => rmSync(pasta, { recursive: true, force: true }))

function png(nome: string, cor: [number, number, number, number], lado = 120): string {
	const p = new PNG({ width: lado, height: lado })
	for (let i = 0; i < p.data.length; i += 4) p.data.set(cor, i)
	const caminho = join(pasta, `${nome}.png`)
	writeFileSync(caminho, PNG.sync.write(p))
	return caminho
}

describe('computeScore com alvo semitransparente', () => {
	/**
	 * O véu do 17 do app (`Yhmcp`): o pen exporta `#2B2823` a 70% sobre nada, e a captura da tela é opaca. As duas
	 * pistas têm de ver o mesmo: o alvo sobre branco, como a de região já faz. O pixelmatch 7.2 mistura o
	 * semitransparente com um xadrez por padrão, e a pista global dava o véu inteiro como diferença.
	 */
	it('o alvo a 70% sobre branco é igual à captura opaca da mesma cor', () => {
		const alvo = png('veu-alvo', [43, 40, 36, 179])
		// 255 + (43 - 255) × 0,702 ≈ 106, e assim por diante
		const captura = png('veu-captura', [106, 104, 101, 255])
		const r = computeScore(alvo, captura)
		expect(r.score).toBeGreaterThan(0.99)
		expect(r.tiles.failing).toHaveLength(0)
	})

	it('e uma cor errada debaixo do véu continua sendo diferença', () => {
		const alvo = png('veu-alvo-2', [43, 40, 36, 179])
		const captura = png('veu-errado', [200, 40, 40, 255])
		expect(computeScore(alvo, captura).score).toBeLessThan(0.1)
	})
})
