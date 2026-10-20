import { describe, expect, it } from 'bun:test'
import { QueryClient } from '@tanstack/react-query'
import { createMemoryHistory } from '@tanstack/react-router'
import type { Cofre } from '../api/cofre'
import type { Api } from '../api/rotasDaApi'
import { Sessao } from '../api/sessao'
import { criarRouterDoApp } from '../rotas/arvore'
import {
	abrirImovel,
	abrirInteresse,
	agirNoErro,
	sairDaAnalise,
	voltarAoExplorar,
	voltarAoImovel,
} from './navegacao'

/** Um cofre por router, com a sessão dentro: sair apaga de verdade (a abertura manda quem tem sessão para a guarda). */
function cofreComSessao(): Cofre {
	let refresh: string | null = 'r1'
	return {
		ler: async () => refresh,
		gravar: async valor => {
			refresh = valor
		},
		apagar: async () => {
			refresh = null
		},
	}
}

/** O router de verdade, com o histórico em memória (como na guarda): a pilha é o que o Voltar do aparelho percorre. */
/** `antes`: entradas do histórico atrás da tela aberta (outra tela do app, sem o `state` de quem abriu). */
async function abrir(caminho: string, antes: string[] = [], telaAtual = '13-explorar') {
	const router = criarRouterDoApp(
		{
			queryClient: new QueryClient(),
			sessao: new Sessao(cofreComSessao(), async () => ({ token: 't', refreshToken: 'r2' })),
			api: { obterJornada: async () => ({ estado: 'PODE_CONTINUAR', telaAtual }) } as unknown as Api,
		},
		{ history: createMemoryHistory({ initialEntries: [...antes, caminho] }) },
	)
	await router.load()
	// o voltar do histórico chega ao router pelo assinante do histórico: espera a carga que ele dispara
	const assentar = async () => {
		await new Promise(r => setTimeout(r, 0))
		await router.load()
	}
	const onde = () => router.state.location.pathname
	/** O Voltar do aparelho: o que ele mostra agora, ou `null` se sairia do app. */
	const voltarDoAparelho = async () => {
		if (!router.history.canGoBack()) return null
		router.history.back()
		await assentar()
		return onde()
	}
	return { router, assentar, onde, voltarDoAparelho }
}

describe('05 → guarda: o passo encerrado sai do histórico', () => {
	it('"Ver apartamentos" troca a 05 pelo explorar: o Voltar não reabre a análise (nem chama o crédito de novo)', async () => {
		const app = await abrir('/analisando')
		await sairDaAnalise(app.router)
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})

	it('com a Didit, a jornada manda a 04A: "Ver apartamentos" passa pela guarda e cai nela (frente 4)', async () => {
		const app = await abrir('/analisando', [], '04A-identidade-por-que-confirmar')
		await sairDaAnalise(app.router)
		await app.assentar()
		expect(app.onde()).toBe('/identidade')
		expect(await app.voltarDoAparelho()).toBeNull()
	})
})

describe('Voltar do detalhe e do interesse é desfazer, nunca empilhar', () => {
	it('explorar → detalhe → Voltar: volta ao explorar, e o Voltar seguinte não reabre o detalhe', async () => {
		const app = await abrir('/explorar')
		await abrirImovel(app.router, 'e1')
		expect(app.onde()).toBe('/imoveis/e1')
		await voltarAoExplorar(app.router)
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})

	it('detalhe aberto por link direto: Voltar troca a entrada pelo explorar (sem sair do app)', async () => {
		const app = await abrir('/imoveis/e1')
		await voltarAoExplorar(app.router)
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})

	it('"Agora não" do 17 volta ao detalhe que o abriu; o Voltar seguinte vai ao explorar', async () => {
		const app = await abrir('/explorar')
		await abrirImovel(app.router, 'e1')
		await abrirInteresse(app.router, 'e1')
		expect(app.onde()).toBe('/imoveis/e1/interesse')
		await voltarAoImovel(app.router, 'e1')
		await app.assentar()
		expect(app.onde()).toBe('/imoveis/e1')
		expect(await app.voltarDoAparelho()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})

	it('"Voltar aos imóveis" depois de enviar desfaz o diálogo e o detalhe: o Voltar não reabre o 17 (que daria 409)', async () => {
		const app = await abrir('/explorar')
		await abrirImovel(app.router, 'e1')
		await abrirInteresse(app.router, 'e1')
		await voltarAoExplorar(app.router)
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})

	it('17 aberto por link direto: "Agora não" troca pelo detalhe, e "Voltar aos imóveis" pelo explorar', async () => {
		const agoraNao = await abrir('/imoveis/e1/interesse')
		await voltarAoImovel(agoraNao.router, 'e1')
		await agoraNao.assentar()
		expect(agoraNao.onde()).toBe('/imoveis/e1')
		expect(await agoraNao.voltarDoAparelho()).toBeNull()

		const depoisDeEnviar = await abrir('/imoveis/e1/interesse')
		await voltarAoExplorar(depoisDeEnviar.router)
		await depoisDeEnviar.assentar()
		expect(depoisDeEnviar.onde()).toBe('/explorar')
		expect(await depoisDeEnviar.voltarDoAparelho()).toBeNull()
	})

	it('detalhe aberto por link direto e depois o 17: "Voltar aos imóveis" não empilha explorar sobre o diálogo', async () => {
		const app = await abrir('/imoveis/e1')
		await abrirInteresse(app.router, 'e1')
		await voltarAoExplorar(app.router)
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		// sobra o detalhe aberto pelo link, atrás: o 17 saiu da pilha
		expect(await app.voltarDoAparelho()).toBe('/imoveis/e1')
	})
})

describe('link direto com outra tela do app atrás no histórico (lacuna achada pelo agente de testes na #284)', () => {
	// `canGoBack()` diz que há para onde voltar, mas o que está atrás não abriu esta tela: voltar levaria para ela
	it('detalhe: Voltar vai ao explorar no lugar do detalhe, e não à tela de trás', async () => {
		// a 05 atrás (a entrada não serve: com sessão, ela manda para a guarda)
		const app = await abrir('/imoveis/e1', ['/analisando'])
		await voltarAoExplorar(app.router)
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBe('/analisando')
	})

	it('17: "Agora não" mostra o detalhe no lugar do diálogo, e não a tela de trás', async () => {
		const app = await abrir('/imoveis/e1/interesse', ['/explorar'])
		await voltarAoImovel(app.router, 'e1')
		await app.assentar()
		expect(app.onde()).toBe('/imoveis/e1')
		expect(await app.voltarDoAparelho()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})
})

describe('"Ver outros imóveis" da tela de erro (menor do revisor na #284)', () => {
	it('do detalhe que veio do explorar: volta a ele, sem empilhar outro explorar', async () => {
		const app = await abrir('/explorar')
		await abrirImovel(app.router, 'e1')
		await agirNoErro(app.router, { tipo: 'explorar', rotulo: 'Ver outros imóveis' })
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})

	it('do detalhe aberto por link: o explorar toma o lugar do imóvel que não existe', async () => {
		const app = await abrir('/imoveis/nao-existe')
		await agirNoErro(app.router, { tipo: 'explorar', rotulo: 'Ver outros imóveis' })
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})

	it('do 17 (o imóvel saiu do ar no envio): volta ao explorar que abriu o detalhe', async () => {
		const app = await abrir('/explorar')
		await abrirImovel(app.router, 'e1')
		await abrirInteresse(app.router, 'e1')
		await agirNoErro(app.router, { tipo: 'explorar', rotulo: 'Ver outros imóveis' })
		await app.assentar()
		expect(app.onde()).toBe('/explorar')
		expect(await app.voltarDoAparelho()).toBeNull()
	})

	it('"Entrar de novo" sai da sessão, limpa o cache e vai à abertura no lugar da tela', async () => {
		const app = await abrir('/explorar')
		const contexto = app.router.options.context
		contexto.queryClient.setQueryData(['jornada'], { estado: 'X' })
		await agirNoErro(app.router, { tipo: 'entrar', rotulo: 'Entrar de novo' })
		await app.assentar()
		expect(await contexto.sessao.temSessao()).toBe(false)
		expect(contexto.queryClient.getQueryData(['jornada'])).toBeUndefined()
		expect(app.onde()).toBe('/abertura')
		expect(await app.voltarDoAparelho()).toBeNull()
	})
})
