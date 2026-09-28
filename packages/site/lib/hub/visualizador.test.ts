import { describe, expect, it } from 'bun:test'
import { afastar, aproximar, comoVisualizar, girar, ZOOM_MAXIMO, ZOOM_MINIMO } from './visualizador'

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
})
