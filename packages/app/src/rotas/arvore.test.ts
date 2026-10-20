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

/** Com sessão, já dentro do app (na 05), e então indo a uma rota da entrada por navegação. */
async function navegarDepoisDeEntrar(caminho: string) {
	const sessao = new Sessao(cofre('r1'), async () => ({ token: 't', refreshToken: 'r2' }))
	const api = {
		obterJornada: async () => ({ estado: 'CPF_INFORMADO', telaAtual: '05-analisando' }) as unknown as Jornada,
	} as unknown as Api
	const history = createMemoryHistory({ initialEntries: ['/'] })
	const router = criarRouterDoApp({ queryClient: new QueryClient(), sessao, api }, { history })
	await router.load()
	await router.navigate({ to: caminho as '/cpf' })
	const depois = router.state.location.pathname
	history.back()
	await router.load()
	return { depois, voltando: router.state.location.pathname }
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
		expect((await abrir('/', true, '04A-identidade-por-que-confirmar')).pathname).toBe('/identidade')
		expect((await abrir('/', true, '04H-face-nao-deu-certo')).pathname).toBe('/identidade/nao-confirmada')
		expect((await abrir('/', true, '13-explorar')).pathname).toBe('/explorar')
		expect((await abrir('/', true, '99-tela-nova')).pathname).toBe('/explorar')
	})

	it('rota protegida sem sessão vai para a abertura, e o ?c= vai junto', async () => {
		const l = await abrir('/explorar?c=ANA1', false)
		expect(l.pathname).toBe('/abertura')
		expect(l.search).toMatchObject({ c: 'ANA1' })
	})
})

describe('as rotas da entrada com sessão ativa (review da #285)', () => {
	for (const caminho of ['/abertura', '/consentimento', '/cpf', '/email', '/codigo', '/fale-com-a-dw'])
		it(`${caminho} leva para onde a jornada está, e o Voltar não cai na entrada`, async () => {
			const { depois, voltando } = await navegarDepoisDeEntrar(caminho)
			expect(depois).toBe('/analisando')
			expect(voltando).not.toBe(caminho)
		})
})

/**
 * O agente de testes achou que trocar o `replace: true` desses redirects por push passava a bateria (#285). É porque o
 * TanStack Router 1.17x segue todo redirect com `replace: true` (`followRedirect`, em `router-core/load-client`): a
 * troca é equivalente. Estes testes fixam o comportamento (a entrada com sessão não ganha lugar no histórico), para
 * que uma versão do router que mude isso reprove aqui.
 */
describe('o redirect da entrada com sessão troca a entrada, não empilha (sobrevivente da #285)', () => {
	const comSessao = () => new Sessao(cofre('r1'), async () => ({ token: 't', refreshToken: 'r2' }))
	const api = {
		obterJornada: async () => ({ estado: 'CPF_INFORMADO', telaAtual: '05-analisando' }) as unknown as Jornada,
	} as unknown as Api

	for (const caminho of ['/abertura', '/consentimento', '/cpf', '/email', '/codigo'])
		it(`${caminho}: a navegação até ela ocupa uma entrada só no histórico, a da tela da jornada`, async () => {
			const history = createMemoryHistory({ initialEntries: ['/'] })
			const router = criarRouterDoApp(
				{ queryClient: new QueryClient(), sessao: comSessao(), api },
				{ history },
			)
			await router.load()
			const antes = history.length
			await router.navigate({ to: caminho as '/cpf' })
			expect(router.state.location.pathname).toBe('/analisando')
			// a navegação pôs uma entrada; o redirect (e o da guarda) a trocou, sem pôr outra
			expect(history.length).toBe(antes + 1)
		})

	it('aberta direto (recarregar ou link) com sessão: o histórico fica com uma entrada', async () => {
		const history = createMemoryHistory({ initialEntries: ['/cpf'] })
		const router = criarRouterDoApp({ queryClient: new QueryClient(), sessao: comSessao(), api }, { history })
		await router.load()
		expect(router.state.location.pathname).toBe('/analisando')
		expect(history.length).toBe(1)
	})
})
