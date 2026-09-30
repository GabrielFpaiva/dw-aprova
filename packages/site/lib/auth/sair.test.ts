import { describe, expect, it } from 'bun:test'
import { avisoDoLogin, LOGIN_COM_SESSAO_ENCERRADA } from './sair'

/**
 * A sessão que cai no Hub (401) leva ao login sozinha. Sem aviso, a pessoa voltava ao login sem saber
 * por quê — e a de conta desativada entrava, caía e voltava, em silêncio, a cada tentativa.
 */
describe('auth · o aviso do login depois da sessão encerrada', () => {
	it('o login da sessão encerrada diz por que a pessoa está ali', () => {
		const busca = new URL(LOGIN_COM_SESSAO_ENCERRADA, 'https://dw.test').search
		expect(avisoDoLogin(busca)).toContain('A sua sessão terminou.')
		expect(avisoDoLogin(busca)).toContain('fale com o Gerente')
	})

	it('o login de sempre não tem aviso', () => {
		expect(avisoDoLogin('')).toBeNull()
		expect(avisoDoLogin('?outra=coisa')).toBeNull()
	})
})
