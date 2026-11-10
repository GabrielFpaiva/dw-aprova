import { describe, expect, it, spyOn } from 'bun:test'
import { CHAVE_DO_MODO } from '../hub/modo'
import { obterClienteAuth } from './cliente'
import { destinoDaBusca } from './destino'
import { avisoDoLogin, LOGIN_COM_SESSAO_ENCERRADA, loginComSessaoEncerrada, sair } from './sair'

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

	/** Task 43: a sessão que cai no meio do uso volta, depois de entrar, à tela em que a pessoa estava. */
	it('o login da sessão encerrada leva a tela de onde a pessoa saiu, e o aviso continua', () => {
		const login = loginComSessaoEncerrada('/dwhub/negociacoes/abc')
		const busca = new URL(login, 'https://dw.test').search
		expect(avisoDoLogin(busca)).toContain('A sua sessão terminou.')
		expect(destinoDaBusca(busca)).toBe('/dwhub/negociacoes/abc')
	})

	it('do início do Hub, o login da sessão encerrada fica como era', () => {
		expect(loginComSessaoEncerrada('/dwhub')).toBe(LOGIN_COM_SESSAO_ENCERRADA)
	})
})

/** Task 118, passo 3 (C-13): outra gerente que entra neste navegador não herda o modo corretor. */
describe('auth · o sair apaga o modo corretor', () => {
	it('a chave sai mesmo quando o signOut falha', async () => {
		process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://supabase.test'
		process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'anon'
		const dados = new Map([[CHAVE_DO_MODO, 'corretor']])
		const destinos: string[] = []
		const global = globalThis as { localStorage?: unknown; window?: unknown }
		const [armazemOriginal, janelaOriginal] = [global.localStorage, global.window]
		global.localStorage = {
			getItem: (k: string) => dados.get(k) ?? null,
			setItem: (k: string, v: string) => void dados.set(k, v),
			removeItem: (k: string) => void dados.delete(k),
		}
		global.window = { location: { replace: (d: string) => destinos.push(d) } }
		const signOut = spyOn(obterClienteAuth().auth, 'signOut').mockRejectedValue(new Error('sem rede'))
		try {
			await sair()
			expect(dados.has(CHAVE_DO_MODO)).toBe(false)
			expect(destinos).toEqual(['/dwhub/login'])
		} finally {
			signOut.mockRestore()
			global.localStorage = armazemOriginal
			global.window = janelaOriginal
		}
	})
})
