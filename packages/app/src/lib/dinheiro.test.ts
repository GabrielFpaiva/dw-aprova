import { describe, expect, it } from 'bun:test'
import { dinheiro } from '../../../site/lib/hub/formatar'
import { formatarReais } from './dinheiro'

describe('dinheiro', () => {
	it('em reais, sem centavos quando redondo', () => {
		expect(formatarReais('189000.00')).toBe('R$ 189.000')
		expect(formatarReais('189000.50')).toBe('R$ 189.000,50')
	})
	it('com espaço comum entre o R$ e o número (o Intl põe um sem quebra)', () => {
		expect(formatarReais('1000.00')).not.toContain(' ')
	})
	it('a mesma regra do Hub (`site/lib/hub/formatar.ts`): o corretor e o cliente leem o mesmo número', () => {
		for (const v of ['189000.00', '189000.50', '1234567.89', '99.90', '250000'])
			expect(formatarReais(v)).toBe(dinheiro(v))
	})
})
