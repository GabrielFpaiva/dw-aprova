import { describe, expect, it } from 'bun:test'
import { mesmoEmail } from './mesmoEmail'

describe('mesmoEmail', () => {
	it('aceita o e-mail com outra caixa, como o EmailSchema da API', () => {
		expect(mesmoEmail('Ana@Example.com', 'ana@example.com')).toBe(true)
	})

	it('aceita espaço nas pontas', () => {
		expect(mesmoEmail('  ana@example.com ', 'ana@example.com')).toBe(true)
	})

	it('recusa outro e-mail', () => {
		expect(mesmoEmail('ana@example.org', 'ana@example.com')).toBe(false)
	})
})
