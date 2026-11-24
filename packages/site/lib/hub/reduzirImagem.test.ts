import { describe, expect, it } from 'bun:test'
import { LADO_MAIOR_DA_FOTO, medidaReduzida, reduzirImagem } from './reduzirImagem'

describe('medidaReduzida', () => {
	it('a foto em pé maior que o teto desce até o lado maior caber, na mesma proporção', () => {
		expect(medidaReduzida({ largura: 3024, altura: 4032 }, 1200)).toEqual({ largura: 900, altura: 1200 })
	})

	it('a foto deitada também', () => {
		expect(medidaReduzida({ largura: 4000, altura: 3000 }, 1200)).toEqual({ largura: 1200, altura: 900 })
	})

	it('a foto que já cabe fica como está (null)', () => {
		expect(medidaReduzida({ largura: 1200, altura: 800 }, 1200)).toBeNull()
	})

	it('o teto do Hub é 1200 px: cobre o cartão e o detalhe do app no iPhone em 3x', () => {
		expect(LADO_MAIOR_DA_FOTO).toBe(1200)
	})
})

describe('reduzirImagem', () => {
	it('sem canvas (ou com qualquer falha no navegador), devolve o arquivo original e o envio segue', async () => {
		const original = new File([new Uint8Array([1, 2, 3])], 'sala.jpg', { type: 'image/jpeg' })
		expect(await reduzirImagem(original)).toBe(original)
	})
})
