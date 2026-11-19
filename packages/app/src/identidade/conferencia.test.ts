import { describe, expect, it } from 'bun:test'
import { decidirDocumento, decidirRosto, escuro, LIMIARES, notas, selfieViva } from './conferencia'

const NO_LIMIAR = {
	similaridade: LIMIARES.similaridade,
	antispoof: LIMIARES.antispoof,
	liveness: LIMIARES.liveness,
}

describe('a conferência no celular (task 29, spec de 17/11)', () => {
	it('os limiares de partida do spike: 0,5 nas três notas', () => {
		expect(NO_LIMIAR).toEqual({ similaridade: 0.5, antispoof: 0.5, liveness: 0.5 })
	})

	it('o documento sem rosto pede outra foto; com um rosto ou mais, segue (a CIN tem a foto fantasma)', () => {
		expect(decidirDocumento(0)).toBe('SEM_ROSTO')
		expect(decidirDocumento(1)).toBe('OK')
		expect(decidirDocumento(2)).toBe('OK')
	})

	it('a selfie é viva com a piscada e as duas notas no limiar', () => {
		expect(selfieViva({ piscou: true, antispoof: 0.5, liveness: 0.5 })).toBe(true)
		expect(selfieViva({ piscou: false, antispoof: 0.9, liveness: 0.9 })).toBe(false)
		expect(selfieViva({ piscou: true, antispoof: 0.49, liveness: 0.9 })).toBe(false)
		expect(selfieViva({ piscou: true, antispoof: 0.9, liveness: 0.49 })).toBe(false)
	})

	it('o rosto confirma com tudo no limiar, e não com a similaridade um centésimo abaixo ou sem piscar', () => {
		expect(decidirRosto({ piscou: true, ...NO_LIMIAR })).toBe('CONFIRMADO')
		expect(decidirRosto({ piscou: true, ...NO_LIMIAR, similaridade: 0.49 })).toBe('ROSTO_NAO_CONFIRMADO')
		expect(decidirRosto({ piscou: false, ...NO_LIMIAR })).toBe('ROSTO_NAO_CONFIRMADO')
	})

	it('a claridade: abaixo de um quarto do branco é escuro', () => {
		expect(escuro(0.24)).toBe(true)
		expect(escuro(0.25)).toBe(false)
	})

	it('as notas que vão à API ficam entre 0 e 1, com três casas', () => {
		expect(notas({ similaridade: 0.61234, antispoof: 1.2, liveness: -0.1 })).toEqual({
			similaridade: 0.612,
			antispoof: 1,
			liveness: 0,
		})
	})
})
