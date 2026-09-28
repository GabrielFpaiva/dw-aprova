import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { RendaDeclarada } from './RendaDeclarada'

describe('RendaDeclarada', () => {
	it('aceita tipo sem valor', () => {
		expect(RendaDeclarada.criar({ tipo: TipoRenda.INFORMAL }).props()).toEqual({
			tipo: TipoRenda.INFORMAL,
			valorMensalCentavos: null,
		})
	})

	it('aceita valor inteiro positivo', () => {
		expect(
			RendaDeclarada.criar({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 }).valorMensalCentavos,
		).toBe(250000)
	})

	for (const valor of [0, -1, 10.5]) {
		it(`recusa valor ${valor}`, () => {
			expect(() => RendaDeclarada.criar({ tipo: TipoRenda.FORMAL, valorMensalCentavos: valor })).toThrow(
				'RENDA_INVALIDA',
			)
		})
	}

	it('recusa tipo desconhecido', () => {
		expect(() => RendaDeclarada.criar({ tipo: 'CLT' as TipoRenda })).toThrow('RENDA_INVALIDA')
	})
})
