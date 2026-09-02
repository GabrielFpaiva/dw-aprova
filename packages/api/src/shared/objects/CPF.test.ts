import { describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import { CPF } from './CPF'

describe('CPF', () => {
	it('aceita um CPF válido e guarda só os dígitos', () => {
		expect(new CPF('529.982.247-25').value).toBe('52998224725')
	})

	it('aceita um CPF já sem pontuação', () => {
		expect(new CPF('52998224725').value).toBe('52998224725')
	})

	it('rejeita primeiro dígito verificador errado', () => {
		expect(() => new CPF('529.982.247-35')).toThrow(BaseError)
	})

	it('rejeita segundo dígito verificador errado', () => {
		expect(() => new CPF('529.982.247-26')).toThrow(BaseError)
	})

	it('rejeita CPF com todos os dígitos iguais', () => {
		expect(() => new CPF('111.111.111-11')).toThrow(BaseError)
	})

	it('rejeita CPF com menos de 11 dígitos', () => {
		expect(() => new CPF('529.982.247')).toThrow(BaseError)
	})

	it('erra com o código CPF_INVALIDO', () => {
		try {
			new CPF('111.111.111-11')
			throw new Error('deveria ter lançado')
		} catch (error) {
			expect((error as BaseError).code).toBe('CPF_INVALIDO')
		}
	})

	it('isValid devolve booleano sem lançar', () => {
		expect(CPF.isValid('529.982.247-25')).toBe(true)
		expect(CPF.isValid('111.111.111-11')).toBe(false)
	})
})
