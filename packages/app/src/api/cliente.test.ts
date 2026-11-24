import { describe, expect, it } from 'bun:test'
import { criarCliente, renovarPelaApi } from './cliente'
import type { Cofre } from './cofre'
import { ErroDaApi, ErroDeRede } from './erros'
import { Sessao } from './sessao'

const cofre = (v: string | null): Cofre => {
	let valor = v
	return {
		ler: async () => valor,
		gravar: async x => {
			valor = x
		},
		apagar: async () => {
			valor = null
		},
	}
}
const resposta = (status: number, corpo: unknown) =>
	new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })

describe('criarCliente', () => {
	it('no 401, renova uma vez e repete o pedido com o token novo', async () => {
		const sessao = new Sessao(cofre('r1'), async () => ({ token: 'novo', refreshToken: 'r2' }))
		await sessao.entrar({ token: 'velho', refreshToken: 'r1' })
		const vistos: (string | null)[] = []
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async (_url, init) => {
				const auth = new Headers(init?.headers).get('authorization')
				vistos.push(auth)
				return auth === 'Bearer novo'
					? resposta(200, { ok: true })
					: resposta(401, { error: 'NAO_AUTENTICADO' })
			},
		})
		expect(await cliente.pedir<unknown>('/jornada')).toEqual({ ok: true })
		expect(vistos).toEqual(['Bearer velho', 'Bearer novo'])
	})

	it('sem token em memória (app recarregado), renova antes do primeiro pedido', async () => {
		let renovacoes = 0
		const sessao = new Sessao(cofre('r1'), async () => {
			renovacoes++
			return { token: 'novo', refreshToken: 'r2' }
		})
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async (_url, init) =>
				new Headers(init?.headers).get('authorization') === 'Bearer novo'
					? resposta(200, { ok: true })
					: resposta(401, { error: 'NAO_AUTENTICADO' }),
		})
		expect(await cliente.pedir<unknown>('/jornada')).toEqual({ ok: true })
		expect(renovacoes).toBe(1)
	})

	it('cofre que devolve "nada" (no iPhone, também o Keychain trancado): SESSAO_INVALIDA sem apagar o cofre', async () => {
		let apagou = false
		const cofreVazio: Cofre = {
			ler: async () => null,
			gravar: async () => {},
			apagar: async () => {
				apagou = true
			},
		}
		const sessao = new Sessao(cofreVazio, async () => ({ token: 'novo', refreshToken: 'r2' }))
		const cliente = criarCliente({ base: 'http://api', sessao, fetch: async () => resposta(200, {}) })
		const erro = await cliente.pedir('/jornada').catch(e => e)
		expect((erro as ErroDaApi).codigo).toBe('SESSAO_INVALIDA')
		expect(apagou).toBe(false)
	})

	it('401 de novo depois da renovação: apaga a sessão e lança SESSAO_INVALIDA, sem laço', async () => {
		const sessao = new Sessao(cofre('r1'), async () => ({ token: 'novo', refreshToken: 'r2' }))
		await sessao.entrar({ token: 'velho', refreshToken: 'r1' })
		let pedidos = 0
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => {
				pedidos++
				return resposta(401, { error: 'NAO_AUTENTICADO' })
			},
		})
		const erro = await cliente.pedir('/jornada').catch(e => e)
		expect(erro).toBeInstanceOf(ErroDaApi)
		expect((erro as ErroDaApi).codigo).toBe('SESSAO_INVALIDA')
		expect(pedidos).toBe(2)
		expect(await sessao.temSessao()).toBe(false)
	})

	it('o pedido que voltou 401 depois de outra renovação usa o token atual, sem renovar de novo', async () => {
		let renovacoes = 0
		const sessao = new Sessao(cofre('r1'), async () => {
			renovacoes++
			return { token: 'novo', refreshToken: 'r2' }
		})
		await sessao.entrar({ token: 'velho', refreshToken: 'r1' })
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async (_url, init) => {
				const auth = new Headers(init?.headers).get('authorization')
				if (auth === 'Bearer velho') {
					// outra chamada renovou enquanto esta estava em voo
					await sessao.renovarUmaVez()
					return resposta(401, { error: 'NAO_AUTENTICADO' })
				}
				return resposta(200, { ok: true })
			},
		})
		expect(await cliente.pedir<unknown>('/jornada')).toEqual({ ok: true })
		expect(renovacoes).toBe(1)
	})

	it('dois pedidos com o token vencido ao mesmo tempo: uma renovação, os dois repetem', async () => {
		let renovacoes = 0
		const sessao = new Sessao(cofre('r1'), async () => {
			renovacoes++
			await new Promise(r => setTimeout(r, 5))
			return { token: 'novo', refreshToken: 'r2' }
		})
		await sessao.entrar({ token: 'velho', refreshToken: 'r1' })
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async (_url, init) =>
				new Headers(init?.headers).get('authorization') === 'Bearer novo'
					? resposta(200, { ok: true })
					: resposta(401, { error: 'NAO_AUTENTICADO' }),
		})
		expect(await Promise.all([cliente.pedir('/jornada'), cliente.pedir('/vitrine')])).toEqual([
			{ ok: true },
			{ ok: true },
		])
		expect(renovacoes).toBe(1)
	})

	it('rede caída na renovação: o erro sobe como ErroDeRede e a sessão fica', async () => {
		const sessao = new Sessao(cofre('r1'), async () => {
			throw new ErroDeRede()
		})
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => resposta(401, { error: 'NAO_AUTENTICADO' }),
		})
		expect(await cliente.pedir('/jornada').catch(e => e)).toBeInstanceOf(ErroDeRede)
		expect(await sessao.temSessao()).toBe(true)
	})

	it('erro da API vira ErroDaApi com o código e os extras', async () => {
		const sessao = new Sessao(cofre(null), async () => ({ token: '', refreshToken: '' }))
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => resposta(422, { error: 'CODIGO_INVALIDO', tentativasRestantes: '3' }),
		})
		const erro = (await cliente
			.pedir('/clientes/identificacao/codigo', { method: 'POST' }, { autenticado: false })
			.catch(e => e)) as ErroDaApi
		expect(erro.codigo).toBe('CODIGO_INVALIDO')
		expect(erro.extras).toEqual({ tentativasRestantes: '3' })
	})

	it('fetch que lança vira ErroDeRede', async () => {
		const sessao = new Sessao(cofre(null), async () => ({ token: '', refreshToken: '' }))
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => {
				throw new TypeError('Failed to fetch')
			},
		})
		expect(
			await cliente.pedir('/vitrine/empreendimentos', {}, { autenticado: false }).catch(e => e),
		).toBeInstanceOf(ErroDeRede)
	})

	it('corpo que não é JSON num 5xx vira ERRO_INESPERADO', async () => {
		const sessao = new Sessao(cofre(null), async () => ({ token: '', refreshToken: '' }))
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => new Response('<html>Bad Gateway</html>', { status: 502 }),
		})
		const erro = (await cliente.pedir('/x', {}, { autenticado: false }).catch(e => e)) as ErroDaApi
		expect(erro.codigo).toBe('ERRO_INESPERADO')
		expect(erro.status).toBe(502)
	})
})

describe('renovarPelaApi', () => {
	it('manda o refresh no corpo e devolve o par novo', async () => {
		let corpo: unknown
		const renovar = renovarPelaApi('http://api', async (url, init) => {
			expect(String(url)).toBe('http://api/clientes/sessao/renovar')
			corpo = JSON.parse(String(init?.body))
			return resposta(200, { token: 't2', refreshToken: 'r2', expiraEm: 'x', refreshExpiraEm: 'y' })
		})
		expect(await renovar('r1')).toMatchObject({ token: 't2', refreshToken: 'r2' })
		expect(corpo).toEqual({ refreshToken: 'r1' })
	})

	it('o 401 da renovação vira SESSAO_INVALIDA', async () => {
		const renovar = renovarPelaApi('http://api', async () => resposta(401, { error: 'SESSAO_INVALIDA' }))
		expect(((await renovar('r1').catch(e => e)) as ErroDaApi).codigo).toBe('SESSAO_INVALIDA')
	})
})
