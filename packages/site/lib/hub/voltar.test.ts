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

	/**
	 * Desde que o Hub navega pelo router (N1), o `referrer` é o do carregamento da página, não o da
	 * tela anterior: quem entrou pelo login digitado tem `referrer` vazio a sessão inteira.
	 */
	it('com histórico e uma navegação dentro do Hub, volta mesmo sem referrer', () =>
		expect(destinoDoVoltar(3, '', ORIGEM, true)).toBe('voltar'))
	it('uma navegação dentro do Hub não inventa histórico numa aba nova', () =>
		expect(destinoDoVoltar(1, '', ORIGEM, true)).toBe('/dwhub'))
})
