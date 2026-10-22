import { describe, expect, it } from 'bun:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PerfilSemCache } from '../hub/api'
import {
	emailDaSessao,
	entrar,
	PRAZO_DA_LEITURA_NO_LOGIN_MS,
	rumoDaSessao,
	rumoDoHub,
	telaDoRumo,
} from './login'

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

/** O que o login lê de `/equipe/me` logo depois da senha (D-15); a conta ativa, por padrão. */
const leitura =
	(lido: PerfilSemCache<unknown>, contador?: { leituras: number }) =>
	async (): Promise<PerfilSemCache<unknown>> => {
		if (contador) contador.leituras++
		return lido
	}
const ATIVA = leitura({ tipo: 'perfil', perfil: { papel: 'CORRETOR' } })
const DESATIVADA = leitura({ tipo: 'conta-desativada', email: 'marina@dwaprova.com.br' })

/**
 * Task 106.9 (D-15): a conta desativada vai ao aviso logo depois da senha, sem cadastrar nem pedir o
 * segundo fator. Qualquer outro resultado da leitura segue o rumo de hoje.
 */
describe('auth · login com a conta desativada', () => {
	for (const exigir2fa of [true, false]) {
		const modo = exigir2fa ? 'com o 2FA exigido' : 'com a flag desligada'

		for (const [nome, nivel] of [
			['sem fator', SEM_FATOR],
			['com fator', FATOR_PENDENTE],
		] as const)
			it(`${modo}, a conta ${nome} vai ao aviso, sem ler o nível`, async () => {
				const { cliente, chamadas } = clienteFalso({ nivel })
				expect(await entrar(credenciais, { cliente, exigir2fa, lerPerfil: DESATIVADA })).toEqual({
					sucesso: true,
					rumo: 'conta-desativada',
				})
				expect(chamadas.nivel).toBe(0)
				expect(chamadas.signOut).toBe(0)
			})

		for (const lido of [
			{ tipo: 'falha', email: null },
			{ tipo: 'sem-sessao' },
			{ tipo: 'perfil', perfil: {} },
		] as const)
			it(`${modo}, a leitura "${lido.tipo}" segue o rumo de hoje`, async () => {
				const { cliente } = clienteFalso({ nivel: SEM_FATOR })
				expect(await entrar(credenciais, { cliente, exigir2fa, lerPerfil: leitura(lido) })).toEqual({
					sucesso: true,
					rumo: exigir2fa ? 'ativar-duas-etapas' : 'liberado',
				})
			})
	}

	it('a senha recusada não lê o perfil', async () => {
		const { cliente } = clienteFalso({ nivel: SEM_FATOR })
		;(cliente.auth as { signInWithPassword: unknown }).signInWithPassword = async () => ({
			error: { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' },
		})
		const contador = { leituras: 0 }
		const resultado = await entrar(credenciais, {
			cliente,
			exigir2fa: true,
			lerPerfil: leitura({ tipo: 'conta-desativada', email: null }, contador),
		})
		expect(resultado.sucesso).toBe(false)
		expect(contador.leituras).toBe(0)
	})

	/**
	 * A leitura do login tem prazo próprio, mais curto que o do aviso: com a API fora do ar, quem entra não
	 * fica 15 s em "Entrando…"; em até 5 s segue o rumo de hoje.
	 */
	it('com a API que não responde, o login segue o rumo de hoje em até 5 s', async () => {
		expect(PRAZO_DA_LEITURA_NO_LOGIN_MS).toBe(5_000)
		const ambiente = process.env.NEXT_PUBLIC_API_URL
		const fetchOriginal = globalThis.fetch
		process.env.NEXT_PUBLIC_API_URL = 'https://api.test'
		const pedidos: string[] = []
		globalThis.fetch = ((url: string, init?: RequestInit) => {
			pedidos.push(url)
			return new Promise<Response>((_resolver, rejeitar) => {
				init?.signal?.addEventListener('abort', () => rejeitar(init.signal?.reason))
			})
		}) as typeof fetch
		try {
			const { cliente } = clienteFalso({ nivel: SEM_FATOR })
			const inicio = Date.now()
			// sem `lerPerfil`: a leitura de verdade, com a sessão do cliente que acabou de entrar
			expect(await entrar(credenciais, { cliente, exigir2fa: true })).toEqual({
				sucesso: true,
				rumo: 'ativar-duas-etapas',
			})
			const passou = Date.now() - inicio
			expect(pedidos).toEqual(['https://api.test/equipe/me'])
			expect(passou).toBeGreaterThanOrEqual(4_900)
			expect(passou).toBeLessThan(6_000)
		} finally {
			globalThis.fetch = fetchOriginal
			if (ambiente === undefined) delete process.env.NEXT_PUBLIC_API_URL
			else process.env.NEXT_PUBLIC_API_URL = ambiente
		}
	}, 8_000)

	it('o aviso leva o destino adiante', () => {
		expect(telaDoRumo('conta-desativada', '/dwhub/clientes')).toBe(
			'/dwhub/conta-desativada?destino=%2Fdwhub%2Fclientes',
		)
		expect(telaDoRumo('conta-desativada', '/dwhub')).toBe('/dwhub/conta-desativada')
	})
})

describe('auth · login com o 2FA exigido', () => {
	it('conta sem fator vai ativar o fator, com a sessão mantida', async () => {
		const { cliente, chamadas } = clienteFalso({ nivel: SEM_FATOR })
		expect(await entrar(credenciais, { cliente, exigir2fa: true, lerPerfil: ATIVA })).toEqual({
			sucesso: true,
			rumo: 'ativar-duas-etapas',
		})
		expect(chamadas.signOut).toBe(0)
	})

	it('conta com fator vai ao código', async () => {
		const { cliente } = clienteFalso({ nivel: FATOR_PENDENTE })
		expect(await entrar(credenciais, { cliente, exigir2fa: true, lerPerfil: ATIVA })).toEqual({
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
			expect(await entrar(credenciais, { cliente, exigir2fa: false, lerPerfil: ATIVA })).toEqual({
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
		expect(await rumoDoHub({ cliente, exigir2fa: true, lerPerfil: ATIVA })).toBe('ativar-duas-etapas')
		expect(chamadas.signOut).toBe(0)
	})

	it('conta com fator e sem o código vai ao código', async () => {
		const { cliente } = clienteFalso({ nivel: FATOR_PENDENTE })
		expect(await rumoDoHub({ cliente, exigir2fa: true, lerPerfil: ATIVA })).toBe('duas-etapas')
	})

	it('conta com o fator confirmado entra', async () => {
		const { cliente } = clienteFalso({ nivel: FATOR_CONFIRMADO })
		expect(await rumoDoHub({ cliente, exigir2fa: true })).toBe('liberado')
	})
})

/**
 * D-15 estendida: a sessão aal1 que ficou no navegador de uma conta desativada não vai cadastrar nem pedir o
 * segundo fator. Antes de mandar a um passo do 2FA, o guard lê `/equipe/me` como o login; a navegação
 * liberada não paga a leitura.
 */
describe('auth · guard do Hub com a conta desativada', () => {
	for (const [nome, nivel] of [
		['sem fator', SEM_FATOR],
		['com fator e sem o código', FATOR_PENDENTE],
	] as const) {
		it(`com o 2FA exigido, a conta ${nome} vai ao aviso`, async () => {
			const { cliente } = clienteFalso({ nivel })
			expect(await rumoDoHub({ cliente, exigir2fa: true, lerPerfil: DESATIVADA })).toBe('conta-desativada')
		})

		for (const lido of [
			{ tipo: 'falha', email: null },
			{ tipo: 'sem-sessao' },
			{ tipo: 'perfil', perfil: {} },
		] as const)
			it(`com o 2FA exigido, a conta ${nome} com a leitura "${lido.tipo}" segue ao 2FA`, async () => {
				const { cliente } = clienteFalso({ nivel })
				expect(await rumoDoHub({ cliente, exigir2fa: true, lerPerfil: leitura(lido) })).toBe(
					rumoDaSessao(nivel),
				)
			})
	}

	it('com a API que não responde, segue ao 2FA em até 5 s (a leitura do login)', async () => {
		const ambiente = process.env.NEXT_PUBLIC_API_URL
		const fetchOriginal = globalThis.fetch
		process.env.NEXT_PUBLIC_API_URL = 'https://api.test'
		const pedidos: string[] = []
		globalThis.fetch = ((url: string, init?: RequestInit) => {
			pedidos.push(url)
			return new Promise<Response>((_resolver, rejeitar) => {
				init?.signal?.addEventListener('abort', () => rejeitar(init.signal?.reason))
			})
		}) as typeof fetch
		try {
			const { cliente } = clienteFalso({ nivel: FATOR_PENDENTE })
			const inicio = Date.now()
			expect(await rumoDoHub({ cliente, exigir2fa: true })).toBe('duas-etapas')
			const passou = Date.now() - inicio
			expect(pedidos).toEqual(['https://api.test/equipe/me'])
			expect(passou).toBeGreaterThanOrEqual(4_900)
			expect(passou).toBeLessThan(6_000)
		} finally {
			globalThis.fetch = fetchOriginal
			if (ambiente === undefined) delete process.env.NEXT_PUBLIC_API_URL
			else process.env.NEXT_PUBLIC_API_URL = ambiente
		}
	}, 8_000)

	it('com o fator confirmado (liberado), não lê o perfil', async () => {
		const { cliente } = clienteFalso({ nivel: FATOR_CONFIRMADO })
		const contador = { leituras: 0 }
		expect(
			await rumoDoHub({
				cliente,
				exigir2fa: true,
				lerPerfil: leitura({ tipo: 'conta-desativada', email: null }, contador),
			}),
		).toBe('liberado')
		expect(contador.leituras).toBe(0)
	})

	it('com a flag desligada, não lê o perfil', async () => {
		const { cliente } = clienteFalso({ nivel: SEM_FATOR })
		const contador = { leituras: 0 }
		expect(
			await rumoDoHub({
				cliente,
				exigir2fa: false,
				lerPerfil: leitura({ tipo: 'conta-desativada', email: null }, contador),
			}),
		).toBe('liberado')
		expect(contador.leituras).toBe(0)
	})

	it('a tela do aviso leva o destino', () => {
		expect(telaDoRumo('conta-desativada', '/dwhub/clientes')).toBe(
			'/dwhub/conta-desativada?destino=%2Fdwhub%2Fclientes',
		)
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
