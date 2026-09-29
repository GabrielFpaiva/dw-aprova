import { describe, expect, it } from 'bun:test'
import { avancarNoLaco, copiasDoLaco, distanciaNoLaco, noLaco } from './carrossel'

describe('carrossel · copiasDoLaco', () => {
	it('duplica no mínimo, para o laço não ter emenda', () => {
		expect(copiasDoLaco(1200, 390)).toBe(2)
		expect(copiasDoLaco(1200, 1200)).toBe(2)
	})

	it('repete o grupo até a faixa poder rolar um período inteiro além da janela', () => {
		// três cards de ~420px não cobrem 1920px: com duas cópias não sobraria rolagem
		expect(copiasDoLaco(1300, 1920)).toBe(3)
		expect(copiasDoLaco(1300, 2560)).toBe(3)
		expect(copiasDoLaco(1000, 2560)).toBe(4)
		for (const [periodo, janela] of [
			[1300, 1920],
			[1000, 2560],
			[700, 390],
		]) {
			const n = copiasDoLaco(periodo, janela)
			expect(n * periodo - janela).toBeGreaterThanOrEqual(periodo)
		}
	})

	it('sem medida ainda (servidor, primeira pintura), fica nas duas cópias', () => {
		expect(copiasDoLaco(0, 1920)).toBe(2)
		expect(copiasDoLaco(Number.NaN, 1920)).toBe(2)
	})
})

describe('carrossel · noLaco', () => {
	it('mantém a posição dentro de um período', () => {
		expect(noLaco(0, 1000)).toBe(0)
		expect(noLaco(999, 1000)).toBe(999)
		expect(noLaco(1000, 1000)).toBe(0)
		expect(noLaco(2350, 1000)).toBe(350)
	})

	it('quem arrasta para trás do início reaparece no fim do período, não trava no zero', () => {
		expect(noLaco(-10, 1000)).toBe(990)
	})

	it('sem período conhecido, não mexe', () => {
		expect(noLaco(42, 0)).toBe(42)
	})
})

describe('carrossel · avancarNoLaco', () => {
	it('anda na velocidade pedida, da direita para a esquerda (rolagem crescente)', () => {
		// um quadro de 50 ms a 40 px/s
		expect(avancarNoLaco(100, 50, 40, 5000)).toBe(102)
	})

	it('volta ao começo ao completar o período', () => {
		expect(avancarNoLaco(999, 50, 40, 1000)).toBe(1)
	})

	it('uma aba que volta do fundo não dá um salto: o passo tem teto', () => {
		expect(avancarNoLaco(0, 60_000, 40, 5000)).toBe(4)
	})
})

describe('carrossel · distanciaNoLaco', () => {
	it('mede o caminho mais curto entre duas posições, nos dois sentidos', () => {
		expect(distanciaNoLaco(130, 100, 1000)).toBe(30)
		expect(distanciaNoLaco(100, 130, 1000)).toBe(-30)
	})

	it('o salto de um período inteiro, que o laço dá na emenda, não é movimento', () => {
		// na emenda o laço escreve ~0,3 px, o navegador arredonda para 0, e a rolagem salta para o
		// fim do período: é a mesma imagem, e o laço não pode achar que alguém rolou a faixa
		expect(distanciaNoLaco(1000, 0, 1000)).toBe(0)
		expect(distanciaNoLaco(0, 1000, 1000)).toBe(0)
		expect(distanciaNoLaco(2000, 1000, 1000)).toBe(0)
	})

	it('atravessando a emenda, conta pelo lado curto', () => {
		expect(distanciaNoLaco(2, 998, 1000)).toBe(4)
		expect(distanciaNoLaco(998, 2, 1000)).toBe(-4)
	})

	it('sem período conhecido, é a diferença simples', () => {
		expect(distanciaNoLaco(50, 20, 0)).toBe(30)
	})
})
