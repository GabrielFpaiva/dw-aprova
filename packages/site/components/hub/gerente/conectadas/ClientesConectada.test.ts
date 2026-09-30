import { describe, expect, it } from 'bun:test'
import { destinoDoCliente } from './ClientesConectada'

describe('hub · A03 para onde a linha do cliente leva', () => {
	it('o Gerente abre o cliente (A04)', () => {
		expect(destinoDoCliente(false, { id: 'c1', processoId: 'p1' })).toBe('/dwhub/clientes/c1')
	})

	/** Teste de 28/09: a linha do correspondente não abria nada. */
	it('o correspondente abre o processo dele (C02)', () => {
		expect(destinoDoCliente(true, { id: 'c1', processoId: 'p1' })).toBe('/dwhub/financiamentos/p1')
	})

	it('o correspondente, sem processo, não tem para onde ir', () => {
		expect(destinoDoCliente(true, { id: 'c1', processoId: null })).toBeUndefined()
	})
})
