import { describe, expect, it } from 'bun:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { emailDaSessao, entrar, rumoDoHub, telaDoRumo } from './login'

/**
 * Task 101-F: com o 2FA exigido, quem já tem conta e não tem fator ia embora com a sessão encerrada
 * (`MFA_NAO_CONFIGURADO`) e um texto pedindo o link do convite, que essa pessoa não tem mais. Agora ela
 * mantém a sessão `aal1` e vai ativar o fator. Com a flag desligada, nada muda.
 */

type Nivel = { currentLevel: 'aal1' | 'aal2'; nextLevel: 'aal1' | 'aal2' }

const SEM_FATOR: Nivel = { currentLevel: 'aal1', nextLevel: 'aal1' }
const FATOR_PENDENTE: Nivel = { currentLevel: 'aal1', nextLevel: 'aal2' }
const FATOR_CONFIRMADO: Nivel = { currentLevel: 'aal2', nextLevel: 'aal2' }

function clienteFalso({ nivel, comSessao = true }: { nivel: Nivel; comSessao?: boolean }) {
	const chamadas = { signOut: 0, nivel: 0 }
	const cliente = {
		auth: {
			signInWithPassword: async () => ({ error: null }),
			getSession: async () => ({
				data: { session: comSessao ? { access_token: 't', user: { email: 'ana@dwaprova.com.br' } } : null },
			}),
			signOut: async () => {
				chamadas.signOut++
				return { error: null }
			},
			mfa: {
				getAuthenticatorAssuranceLevel: async () => {
					chamadas.nivel++
					return { data: nivel, error: null }
				},
			},
		},
	} as unknown as SupabaseClient
	return { cliente, chamadas }
}

const credenciais = { email: 'marina@dwaprova.com.br', senha: 'uma-senha-longa' }

describe('auth · login com o 2FA exigido', () => {
	it('conta sem fator vai ativar o fator, com a sessão mantida', async () => {
		const { cliente, chamadas } = clienteFalso({ nivel: SEM_FATOR })
		expect(await entrar(credenciais, { cliente, exigir2fa: true })).toEqual({
			sucesso: true,
			rumo: 'ativar-duas-etapas',
		})
		expect(chamadas.signOut).toBe(0)
	})

	it('conta com fator vai ao código', async () => {
		const { cliente } = clienteFalso({ nivel: FATOR_PENDENTE })
		expect(await entrar(credenciais, { cliente, exigir2fa: true })).toEqual({
			sucesso: true,
			rumo: 'duas-etapas',
		})
	})
})

describe('auth · login com a flag desligada', () => {
	for (const [nome, nivel] of [
		['sem fator', SEM_FATOR],
		['com fator', FATOR_PENDENTE],
	] as const) {
		it(`conta ${nome} entra direto, sem ler o nível`, async () => {
			const { cliente, chamadas } = clienteFalso({ nivel })
			expect(await entrar(credenciais, { cliente, exigir2fa: false })).toEqual({
				sucesso: true,
				rumo: 'liberado',
			})
			expect(chamadas.nivel).toBe(0)
			expect(chamadas.signOut).toBe(0)
		})
	}
})

describe('auth · guard do Hub com o 2FA exigido', () => {
	it('sem sessão, o login', async () => {
		const { cliente } = clienteFalso({ nivel: FATOR_CONFIRMADO, comSessao: false })
		expect(await rumoDoHub({ cliente, exigir2fa: true })).toBe('login')
	})

	it('conta sem fator vai ativar o fator, com a sessão mantida', async () => {
		const { cliente, chamadas } = clienteFalso({ nivel: SEM_FATOR })
		expect(await rumoDoHub({ cliente, exigir2fa: true })).toBe('ativar-duas-etapas')
		expect(chamadas.signOut).toBe(0)
	})

	it('conta com fator e sem o código vai ao código', async () => {
		const { cliente } = clienteFalso({ nivel: FATOR_PENDENTE })
		expect(await rumoDoHub({ cliente, exigir2fa: true })).toBe('duas-etapas')
	})

	it('conta com o fator confirmado entra', async () => {
		const { cliente } = clienteFalso({ nivel: FATOR_CONFIRMADO })
		expect(await rumoDoHub({ cliente, exigir2fa: true })).toBe('liberado')
	})
})

describe('auth · guard do Hub com a flag desligada', () => {
	for (const [nome, nivel] of [
		['sem fator', SEM_FATOR],
		['com fator', FATOR_PENDENTE],
	] as const) {
		it(`conta ${nome} entra, sem ler o nível`, async () => {
			const { cliente, chamadas } = clienteFalso({ nivel })
			expect(await rumoDoHub({ cliente, exigir2fa: false })).toBe('liberado')
			expect(chamadas.nivel).toBe(0)
			expect(chamadas.signOut).toBe(0)
		})
	}

	it('sem sessão, o login', async () => {
		const { cliente } = clienteFalso({ nivel: SEM_FATOR, comSessao: false })
		expect(await rumoDoHub({ cliente, exigir2fa: false })).toBe('login')
	})
})

describe('auth · a tela de cada rumo leva o destino', () => {
	it('a ativação leva o destino adiante', () => {
		expect(telaDoRumo('ativar-duas-etapas', '/dwhub/negociacoes/abc')).toBe(
			'/dwhub/ativar-duas-etapas?destino=%2Fdwhub%2Fnegociacoes%2Fabc',
		)
		expect(telaDoRumo('ativar-duas-etapas', '/dwhub')).toBe('/dwhub/ativar-duas-etapas')
	})

	it('o código e o login também', () => {
		expect(telaDoRumo('duas-etapas', '/dwhub/clientes')).toBe(
			'/dwhub/duas-etapas?destino=%2Fdwhub%2Fclientes',
		)
		expect(telaDoRumo('login', '/dwhub/clientes')).toBe('/dwhub/login?destino=%2Fdwhub%2Fclientes')
	})

	it('liberado é o próprio destino', () => {
		expect(telaDoRumo('liberado', '/dwhub/clientes')).toBe('/dwhub/clientes')
	})
})

describe('auth · o e-mail da sessão, para a ativação dizer de quem é a conta', () => {
	it('com sessão, o e-mail dela', async () => {
		const { cliente } = clienteFalso({ nivel: SEM_FATOR })
		expect(await emailDaSessao({ cliente })).toBe('ana@dwaprova.com.br')
	})

	it('sem sessão, nenhum', async () => {
		const { cliente } = clienteFalso({ nivel: SEM_FATOR, comSessao: false })
		expect(await emailDaSessao({ cliente })).toBeNull()
	})
})
