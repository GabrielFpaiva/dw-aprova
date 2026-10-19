import { describe, expect, it } from 'bun:test'
import { resultadoDoCredito } from './resultado'

describe('resultado do crédito (reação local da 05, plano R4)', () => {
	it('PODE_CONTINUAR mostra a 06', () => expect(resultadoDoCredito('PODE_CONTINUAR')).toBe('pode-continuar'))
	it('BLOQUEADO_CORRETOR mostra a 07', () =>
		expect(resultadoDoCredito('BLOQUEADO_CORRETOR')).toBe('precisa-avaliar'))
	it('qualquer outro estado (já passou do crédito) segue para a guarda', () => {
		expect(resultadoDoCredito('EM_ANALISE')).toBe('seguir')
		expect(resultadoDoCredito('CPF_INFORMADO')).toBe('seguir')
		expect(resultadoDoCredito('ESTADO_NOVO_DA_API')).toBe('seguir')
	})
})
