import { describe, expect, it } from 'bun:test'
import { QueryClient } from '@tanstack/react-query'
import { createMemoryHistory } from '@tanstack/react-router'
import type { Cofre } from '../api/cofre'
import type { Api } from '../api/rotasDaApi'
import { Sessao } from '../api/sessao'
import type { Jornada } from '../api/tipos'
import { criarRouterDoApp } from './arvore'

const cofre = (valor: string | null): Cofre => ({
	ler: async () => valor,
	gravar: async () => {},
	apagar: async () => {},
})

async function abrir(caminho: string, comSessao: boolean, telaAtual = '05-analisando') {
	const sessao = new Sessao(cofre(comSessao ? 'r1' : null), async () => ({ token: 't', refreshToken: 'r2' }))
	const api = {
		obterJornada: async () => ({ estado: 'CPF_INFORMADO', telaAtual }) as unknown as Jornada,
	} as unknown as Api
	const router = criarRouterDoApp(
		{ queryClient: new QueryClient(), sessao, api },
		{ history: createMemoryHistory({ initialEntries: [caminho] }) },
	)
	await router.load()
	return router.state.location
}

describe('a guarda /', () => {
	it('sem sessão, vai para a abertura', async () => {
		expect((await abrir('/', false)).pathname).toBe('/abertura')
	})

	it('sem sessão, o ?c= do link do corretor vai junto para a abertura (C1)', async () => {
		const l = await abrir('/?c=ANA1', false)
		expect(l.pathname).toBe('/abertura')
		expect(l.search).toMatchObject({ c: 'ANA1' })
	})

	it('com sessão, vai para a rota da tela que a API manda', async () => {
		expect((await abrir('/', true, '05-analisando')).pathname).toBe('/analisando')
		expect((await abrir('/', true, '04A-identidade-por-que-confirmar')).pathname).toBe('/explorar')
		expect((await abrir('/', true, '99-tela-nova')).pathname).toBe('/explorar')
	})

	it('rota protegida sem sessão vai para a abertura, e o ?c= vai junto', async () => {
		const l = await abrir('/explorar?c=ANA1', false)
		expect(l.pathname).toBe('/abertura')
		expect(l.search).toMatchObject({ c: 'ANA1' })
	})
})
