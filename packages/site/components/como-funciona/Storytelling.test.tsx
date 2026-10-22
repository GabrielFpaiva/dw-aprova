import { describe, expect, test } from 'bun:test'
import { TAMANHOS_DO_PASSO } from './Storytelling'

/** Resolve o `sizes` para a largura da janela: o primeiro candidato cuja media query vale. */
function larguraDaFoto(sizes: string, vw: number): number {
	for (const candidato of sizes.split(/,\s*(?![^()]*\))/)) {
		const media = /^\(min-width:\s*(\d+)px\)\s*(.+)$/.exec(candidato)
		if (media && vw < Number(media[1])) continue
		const valor = media ? media[2] : candidato
		const conta = /^calc\(100vw - (\d+)px\)$/.exec(valor)
		return conta ? vw - Number(conta[1]) : Number.parseInt(valor, 10)
	}
	throw new Error('sizes sem candidato')
}

describe('TAMANHOS_DO_PASSO', () => {
	// largura medida da `.lp-passo-foto` no Chromium (getBoundingClientRect), a 1x
	const medidas: [number, number][] = [
		[390, 358],
		[819, 787],
		[820, 304],
		[901, 385],
		[1024, 508],
		[1085, 569],
		[1151, 635],
		[1152, 636],
		[1440, 636],
	]
	for (const [vw, medida] of medidas) {
		test(`a ${vw} px declara ${medida} px`, () => {
			expect(Math.abs(larguraDaFoto(TAMANHOS_DO_PASSO, vw) - medida)).toBeLessThanOrEqual(2)
		})
	}
})
