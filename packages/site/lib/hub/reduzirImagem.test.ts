import { describe, expect, it } from 'bun:test'
import {
	type AmbienteDaImagem,
	LADO_MAIOR_DA_FOTO,
	medidaReduzida,
	reduzirImagem,
	reduzirUmaPorVez,
} from './reduzirImagem'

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

/** Um navegador de mentira: anota o que o canvas pintou, na ordem. */
function ambienteDeMentira(pintado: string[], largura = 2400, altura = 1800): AmbienteDaImagem {
	return {
		lerImagem: async () => ({ width: largura, height: altura, close: () => void pintado.push('close') }),
		criarCanvas: (l, a) => ({
			contexto: {
				set fillStyle(cor: string) {
					pintado.push(`cor ${cor}`)
				},
				fillRect: () => void pintado.push('fundo'),
				drawImage: () => void pintado.push('foto'),
			},
			gerar: async () => {
				pintado.push(`jpeg ${l}x${a}`)
				return new Blob([new Uint8Array([9])], { type: 'image/jpeg' })
			},
		}),
	}
}

describe('reduzirImagem no navegador', () => {
	const grande = () => new File([new Uint8Array(5000)], 'planta.png', { type: 'image/png' })

	it('o PNG transparente ganha fundo branco antes da foto: o JPEG não tem transparência e ficaria preto', async () => {
		const pintado: string[] = []
		await reduzirImagem(grande(), ambienteDeMentira(pintado))
		expect(pintado.slice(0, 3)).toEqual(['cor #fff', 'fundo', 'foto'])
	})

	it('reduz a 1200 px e devolve um JPEG com o nome trocado', async () => {
		const pintado: string[] = []
		const reduzida = await reduzirImagem(grande(), ambienteDeMentira(pintado))
		expect(pintado).toContain('jpeg 1200x900')
		expect(reduzida.type).toBe('image/jpeg')
		expect(reduzida.name).toBe('planta.jpg')
	})
})

describe('reduzirUmaPorVez', () => {
	it('decodifica uma foto de cada vez: vinte fotos da câmera juntas estouram a memória do Hub no iPhone', async () => {
		let emAndamento = 0
		let maximo = 0
		const reduzir = async (f: File) => {
			emAndamento++
			maximo = Math.max(maximo, emAndamento)
			await new Promise(r => setTimeout(r, 2))
			emAndamento--
			return f
		}
		const fotos = Array.from({ length: 5 }, (_, i) => new File([new Uint8Array(1)], `${i}.jpg`))
		const prontas = await reduzirUmaPorVez(fotos, reduzir)
		expect(maximo).toBe(1)
		expect(prontas.map(f => f.name)).toEqual(['0.jpg', '1.jpg', '2.jpg', '3.jpg', '4.jpg'])
	})
})
