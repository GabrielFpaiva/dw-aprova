import { describe, expect, it } from 'bun:test'
import { destinoDoVoltar } from './voltar'

const ORIGEM = 'https://hub.dwaprova.com.br'

describe('hub · voltar da G06', () => {
	it('aberta direto (sem histórico), mesma origem: vai para o início do Hub', () =>
		expect(destinoDoVoltar(1, ORIGEM, ORIGEM)).toBe('/dwhub'))
	it('com histórico e mesma origem: volta', () =>
		expect(destinoDoVoltar(2, `${ORIGEM}/dwhub/clientes`, ORIGEM)).toBe('voltar'))
	it('com histórico, mas referrer de outra origem: vai para o início do Hub', () =>
		expect(destinoDoVoltar(2, 'https://outro-site.com/pagina', ORIGEM)).toBe('/dwhub'))
	it('com histórico, mas sem referrer (aberta direto numa aba com histórico): vai para o início do Hub', () =>
		expect(destinoDoVoltar(2, '', ORIGEM)).toBe('/dwhub'))
})
