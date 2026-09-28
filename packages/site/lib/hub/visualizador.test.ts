import { describe, expect, it } from 'bun:test'
import {
	afastar,
	aproximar,
	caixaDaImagem,
	comoVisualizar,
	girar,
	ZOOM_MAXIMO,
	ZOOM_MINIMO,
} from './visualizador'

describe('hub · visualizador de documento', () => {
	it('PNG e JPEG abrem como imagem; PDF, no leitor do navegador', () => {
		expect(comoVisualizar('image/png')).toBe('imagem')
		expect(comoVisualizar('image/jpeg')).toBe('imagem')
		expect(comoVisualizar('image/jpg')).toBe('imagem')
		expect(comoVisualizar('application/pdf')).toBe('pdf')
	})

	it('tipo que a API não aceita não tem como ser mostrado', () => {
		expect(comoVisualizar('application/zip')).toBeNull()
		expect(comoVisualizar('')).toBeNull()
	})

	it('o zoom anda de 25 em 25% e para nos limites', () => {
		expect(aproximar(1)).toBe(1.25)
		expect(afastar(1)).toBe(0.75)
		expect(aproximar(ZOOM_MAXIMO)).toBe(ZOOM_MAXIMO)
		expect(afastar(ZOOM_MINIMO)).toBe(ZOOM_MINIMO)
	})

	it('girar dá a volta de 90 em 90 graus', () => {
		expect(girar(0)).toBe(90)
		expect(girar(270)).toBe(0)
	})

	/** Foto em pé, 600×800 (proporção 4/3), num visualizador de 900 px de largura útil. */
	const foto = { largura: 900, proporcao: 800 / 600 }

	it('sem giro, a imagem ocupa a largura vezes o zoom, e a caixa é a própria imagem', () => {
		expect(caixaDaImagem({ ...foto, zoom: 1, graus: 0 })).toEqual({
			caixa: { largura: 900, altura: 1200 },
			imagem: { largura: 900, altura: 1200 },
		})
		expect(caixaDaImagem({ ...foto, zoom: 2, graus: 180 }).caixa).toEqual({ largura: 1800, altura: 2400 })
	})

	/**
	 * Deitada, o que ocupa a largura é a altura da imagem — e a caixa troca os lados, para a rolagem
	 * alcançar o documento inteiro (o `rotate` sozinho não muda a caixa de layout).
	 */
	it('girada de lado, a caixa troca largura e altura e a imagem continua na largura', () => {
		expect(caixaDaImagem({ ...foto, zoom: 1, graus: 90 })).toEqual({
			caixa: { largura: 900, altura: 675 },
			imagem: { largura: 675, altura: 900 },
		})
		expect(caixaDaImagem({ ...foto, zoom: 2, graus: 270 }).caixa).toEqual({ largura: 1800, altura: 1350 })
	})
})
