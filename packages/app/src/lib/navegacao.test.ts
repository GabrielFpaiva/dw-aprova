import { describe, expect, it } from 'bun:test'
import { QueryClient } from '@tanstack/react-query'
import { createMemoryHistory } from '@tanstack/react-router'
import type { Cofre } from '../api/cofre'
import type { Api } from '../api/rotasDaApi'
import { Sessao } from '../api/sessao'
import { criarRouterDoApp } from '../rotas/arvore'
import { abrirImovel, abrirInteresse, sairDaAnalise, voltarAoExplorar, voltarAoImovel } from './navegacao'

const cofre: Cofre = { ler: async () => 'r1', gravar: async () => {}, apagar: async () => {} }

/** O router de verdade, com o histórico em memória (como na guarda): a pilha é o que o Voltar do aparelho percorre. */
async function abrir(caminho: string) {
	const router = criarRouterDoApp(
		{
			queryClient: new QueryClient(),
			sessao: new Sessao(cofre, async () => ({ token: 't', refreshToken: 'r2' })),
			api: {} as Api,
		},
		{ history: createMemoryHistory({ initialEntries: [caminho] }) },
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

describe('05 → 13: o passo encerrado sai do histórico', () => {
	it('"Ver apartamentos" troca a 05 pelo explorar: o Voltar não reabre a análise (nem chama o crédito de novo)', async () => {
		const app = await abrir('/analisando')
		await sairDaAnalise(app.router)
		expect(app.onde()).toBe('/explorar')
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
