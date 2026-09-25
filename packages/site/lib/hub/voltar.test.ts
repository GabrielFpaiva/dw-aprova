import { describe, expect, it } from 'bun:test'
import { destinoDoVoltar } from './voltar'

describe('hub · voltar da G06', () => {
	it('aberta direto (sem histórico): vai para o início do Hub', () =>
		expect(destinoDoVoltar(1)).toBe('/dwhub'))
	it('com histórico: volta', () => expect(destinoDoVoltar(2)).toBe('voltar'))
})
