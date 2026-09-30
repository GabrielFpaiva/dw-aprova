import { describe, expect, it } from 'bun:test'
import { ESTADOS_CIVIS, ehEstadoCivil, rotuloDoEstadoCivil } from './estadoCivil'

describe('estado civil (task 57)', () => {
	it('as cinco opções da API, com os rótulos da A14', () => {
		expect(ESTADOS_CIVIS.map(e => e.rotulo)).toEqual([
			'Solteiro(a)',
			'Casado(a)',
			'União estável',
			'Divorciado(a)',
			'Viúvo(a)',
		])
	})

	it('rótulo do declarado; nulo sem declaração ou valor desconhecido', () => {
		expect(rotuloDoEstadoCivil('UNIAO_ESTAVEL')).toBe('União estável')
		expect(rotuloDoEstadoCivil(null)).toBeNull()
		expect(rotuloDoEstadoCivil('')).toBeNull()
		expect(rotuloDoEstadoCivil('NAMORANDO')).toBeNull()
	})

	it('reconhece só os valores da API', () => {
		expect(ehEstadoCivil('VIUVO')).toBe(true)
		expect(ehEstadoCivil('')).toBe(false)
	})
})
