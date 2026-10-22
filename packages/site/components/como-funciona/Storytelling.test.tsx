import { describe, expect, test } from 'bun:test'
import { createRequire } from 'node:module'
import { imageConfigDefault } from 'next/dist/shared/lib/image-config'
import { COMO_FUNCIONA } from '@/lib/conteudo'
import { configDoSite } from '@/next.config'
import { TAMANHOS_DO_PASSO } from './Storytelling'

/** O `image-size` que o Next traz compilado lê o cabeçalho do JPEG; o pacote não traz os tipos. */
const { imageSize } = createRequire(import.meta.url)('next/dist/compiled/image-size') as {
	imageSize: (caminho: string) => { width?: number; height?: number }
}

/** Resolve o `sizes` para a largura da janela: o primeiro candidato cuja media query vale. */
function larguraDaFoto(sizes: string, vw: number): number {
	for (const candidato of sizes.split(/,\s*(?![^()]*\))/)) {
		const media = /^\((min|max)-width:\s*(\d+)px\)\s*(.+)$/.exec(candidato)
		if (media && (media[1] === 'min' ? vw < Number(media[2]) : vw > Number(media[2]))) continue
		const valor = media ? (media[3] ?? '') : candidato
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
		test(`a ${vw} px a coluna mede ${medida} px`, () => {
			expect(Math.abs(coluna(vw) - medida)).toBeLessThanOrEqual(2)
		})
	}
})

describe('TAMANHOS_DO_PASSO · o que ele declara, por faixa', () => {
	// a largura desenhada da foto mais larga (passo-academia, 1400 × 933): max(coluna, 400 × 1,5005)
	// a partir de 820 px; abaixo, max(coluna, 240 × 1,5005), 361 px até 392 px de tela
	const declarado: [number, number][] = [
		[320, 361],
		[390, 361],
		[392, 361],
		[393, 361],
		[394, 362],
		[819, 787],
		[820, 601],
		[900, 601],
		[1116, 601],
		[1117, 601],
		[1151, 635],
		[1152, 636],
		[1440, 636],
	]
	for (const [vw, largura] of declarado) {
		test(`a ${vw} px declara ${largura} px`, () => {
			expect(larguraDaFoto(TAMANHOS_DO_PASSO, vw)).toBe(largura)
		})
	}

	// o grande demais também é defeito: pede um candidato maior do que a foto desenhada usa
	for (const vw of [320, 390, 392, 393, 819, 820, 900, 1024, 1116, 1117, 1151, 1152, 1440]) {
		test(`a ${vw} px nunca declara mais que a foto mais larga desenhada + 2 px`, () => {
			const maisLarga = Math.max(
				...COMO_FUNCIONA.midia.passos.map(foto => {
					const { width: largura = 0, height: altura = 1 } = imageSize(`public${foto}`)
					return Math.max(coluna(vw), ((vw >= 820 ? 400 : 240) * largura) / altura)
				}),
			)
			expect(larguraDaFoto(TAMANHOS_DO_PASSO, vw)).toBeLessThanOrEqual(maisLarga + 2)
		})
	}
})

/** A largura da coluna da foto (`.lp-passos-layout`), conferida acima contra a medida. */
function coluna(vw: number): number {
	if (vw >= 1152) return 636
	return vw >= 820 ? vw - 516 : vw - 32
}

/** Os candidatos que o build gera para o `sizes` do passo, que não tem ` NNvw`: `imageSizes` e
 * `deviceSizes` do `next.config.ts`. */
const CANDIDATOS = [...imageConfigDefault.imageSizes, ...(configDoSite(undefined).images?.deviceSizes ?? [])]

describe('TAMANHOS_DO_PASSO · a foto desenhada, não a caixa (revisão da 106.10)', () => {
	// a `.lp-passo-foto` tem 400 px de altura a partir de 820 px e 240 abaixo, com `cover`: a foto
	// horizontal é desenhada com altura × proporção, mais larga que a coluna estreita. Sem zoom.
	const telas: [number, number][] = [
		[820, 2],
		[901, 2],
		[1024, 1],
		[1024, 2],
		[1085, 2],
		[1151, 2],
		[1440, 1],
		[1440, 2],
		[320, 2],
		[390, 2],
		[390, 3],
		[360, 2],
	]
	for (const foto of COMO_FUNCIONA.midia.passos) {
		const { width: largura = 0, height: altura = 1 } = imageSize(`public${foto}`)
		for (const [vw, dpr] of telas) {
			test(`${foto.split('/').pop()} a ${vw} px, ${dpr}x: um px de imagem por px do aparelho, ou o que a foto inteira dá`, () => {
				const desenhada = Math.max(coluna(vw), ((vw >= 820 ? 400 : 240) * largura) / altura)
				const pedido = CANDIDATOS.find(w => w >= larguraDaFoto(TAMANHOS_DO_PASSO, vw) * dpr) ?? 1920
				// o otimizador não amplia: o candidato maior que a foto entrega a foto inteira
				const densidade = Math.min(pedido, largura) / desenhada
				expect(densidade).toBeGreaterThanOrEqual(Math.min(dpr, largura / desenhada) - 0.005)
			})
		}
	}
})
