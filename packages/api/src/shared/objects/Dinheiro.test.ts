import { describe, expect, it } from 'bun:test'
import { comissaoDe, dinheiroNormalizado, percentualNormalizado } from './Dinheiro'

describe('Dinheiro', () => {
	describe('dinheiroNormalizado', () => {
		it('devolve reais com duas casas, como o Postgres devolve um numeric(12, 2)', () => {
			expect(dinheiroNormalizado('289000')).toBe('289000.00')
			expect(dinheiroNormalizado('289000.5')).toBe('289000.50')
			expect(dinheiroNormalizado('0289000.55')).toBe('289000.55')
			expect(dinheiroNormalizado('9999999999.99')).toBe('9999999999.99')
		})

		it('recusa o que o numeric(12, 2) não guarda, o negativo, o zero e o formato brasileiro', () => {
			for (const valor of ['', '-1', '0', '0.00', '1.234', '12345678901', '1,50', '1e5', ' 10', 'abc']) {
				expect(dinheiroNormalizado(valor)).toBeNull()
			}
		})
	})

	describe('percentualNormalizado', () => {
		it('devolve o percentual com duas casas, de 0,01 a 100', () => {
			expect(percentualNormalizado('5')).toBe('5.00')
			expect(percentualNormalizado('5.5')).toBe('5.50')
			expect(percentualNormalizado('0.01')).toBe('0.01')
			expect(percentualNormalizado('100')).toBe('100.00')
			expect(percentualNormalizado('007.25')).toBe('7.25')
		})

		it('recusa zero, acima de 100, três casas e vírgula', () => {
			for (const valor of ['0', '0.00', '100.01', '101', '1000', '5.555', '5,5', '-5', '']) {
				expect(percentualNormalizado(valor)).toBeNull()
			}
		})
	})

	describe('comissaoDe', () => {
		it('é VGV × percentual, em centavos exatos', () => {
			expect(comissaoDe('289000.00', '5.00')).toBe('14450.00')
			expect(comissaoDe('250000.00', '1.50')).toBe('3750.00')
			expect(comissaoDe('9999999999.99', '100.00')).toBe('9999999999.99')
		})

		/** Sem ponto flutuante: 0,1 + 0,2 não entra aqui. */
		it('arredonda o meio centavo para cima, e só no fim', () => {
			// 100,01 × 2,5% = 2,50025 → 2,50
			expect(comissaoDe('100.01', '2.50')).toBe('2.50')
			// 100,10 × 2,5% = 2,5025 → 2,50
			expect(comissaoDe('100.10', '2.50')).toBe('2.50')
			// 100,20 × 2,5% = 2,505 → 2,51 (meio centavo sobe)
			expect(comissaoDe('100.20', '2.50')).toBe('2.51')
			// 0,01 × 0,01% = 0,000001 → 0,00
			expect(comissaoDe('0.01', '0.01')).toBe('0.00')
		})
	})
})
