import { describe, expect, it } from 'bun:test'
import { codigoDoLink } from './link'

describe('codigoDoLink (o ?c= do link do corretor)', () => {
	it('lê o código do corretor do endereço', () => {
		expect(codigoDoLink({ c: 'ANA1' })).toBe('ANA1')
		expect(codigoDoLink({ c: ' ANA1 ' })).toBe('ANA1')
	})

	it('sem código, vazio, longo demais ou que não é texto: nenhum (a API recusaria acima de 16)', () => {
		expect(codigoDoLink({})).toBeUndefined()
		expect(codigoDoLink({ c: '' })).toBeUndefined()
		expect(codigoDoLink({ c: 'X'.repeat(17) })).toBeUndefined()
		expect(codigoDoLink({ c: 123 })).toBeUndefined()
		expect(codigoDoLink({ c: ['A', 'B'] })).toBeUndefined()
	})
})
