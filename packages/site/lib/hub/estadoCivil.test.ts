import { describe, expect, it } from 'bun:test'
import { ESTADOS_CIVIS, ehEstadoCivil, rotuloDoEstadoCivil, textoDaCertidao } from './estadoCivil'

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

	/**
	 * Task 105: o texto sai da certidão que a vaga da segunda leva traz da API (`certidaoDo`), e não do estado
	 * civil de novo aqui: a regra mora num lugar só (review da task 105).
	 */
	it('o texto da certidão que a segunda leva pede, pelo tipo da vaga', () => {
		expect(textoDaCertidao('CERTIDAO_NASCIMENTO')).toBe('A segunda leva pede a certidão de nascimento.')
		expect(textoDaCertidao('CERTIDAO_ESTADO_CIVIL')).toBe(
			'A segunda leva pede a certidão de estado civil: a de casamento, com a averbação do divórcio ou do óbito quando houver.',
		)
		expect(textoDaCertidao('FGTS')).toBeUndefined()
	})
})
