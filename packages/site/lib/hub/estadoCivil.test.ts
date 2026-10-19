import { describe, expect, it } from 'bun:test'
import { ESTADOS_CIVIS, ehEstadoCivil, rotuloDoEstadoCivil, textoDaSegundaLeva } from './estadoCivil'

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

	/** Task 105: a certidão da segunda leva sai do estado civil, como `certidaoDo` na API. */
	it('a certidão que a segunda leva pede', () => {
		const nascimento = 'A segunda leva pede a certidão de nascimento.'
		const casamento =
			'A segunda leva pede a certidão de estado civil: a de casamento, com a averbação do divórcio ou do óbito quando houver.'
		expect(textoDaSegundaLeva('SOLTEIRO')).toBe(nascimento)
		expect(textoDaSegundaLeva('UNIAO_ESTAVEL')).toBe(nascimento)
		for (const estado of ['CASADO', 'DIVORCIADO', 'VIUVO'] as const)
			expect(textoDaSegundaLeva(estado)).toBe(casamento)
	})
})
