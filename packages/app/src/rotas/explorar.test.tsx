import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import type { Cofre } from '../api/cofre'
import type { Api } from '../api/rotasDaApi'
import { Sessao } from '../api/sessao'
import { criarRouterDoApp } from './arvore'

/**
 * A 05 montada de verdade, em `StrictMode` (que em desenvolvimento roda os efeitos duas vezes), com o router em
 * memória e a API de mentira. O DOM é o do happy-dom, só neste arquivo: o resto da bateria roda sem `document`.
 */
beforeAll(() => GlobalRegistrator.register())
afterAll(() => GlobalRegistrator.unregister())

const cofre: Cofre = { ler: async () => 'r1', gravar: async () => {}, apagar: async () => {} }

async function esperarAte(condicao: () => boolean, ms = 2_000) {
	const fim = Date.now() + ms
	while (!condicao()) {
		if (Date.now() > fim) throw new Error('a condição não chegou')
		await new Promise(r => setTimeout(r, 10))
	}
}

describe('05 · Analisando (RotaDaAnalise)', () => {
	it('em StrictMode, chama o POST /jornada/credito uma vez só (M8: o ref segura, o isIdle não)', async () => {
		let creditos = 0
		const api = {
			// não responde: a contagem é a da montagem, e a tela fica na 05
			avaliarCredito: () => {
				creditos++
				return new Promise(() => {})
			},
		} as unknown as Api
		const queryClient = new QueryClient()
		const router = criarRouterDoApp(
			{ queryClient, sessao: new Sessao(cofre, async () => ({ token: 't', refreshToken: 'r2' })), api },
			{ history: createMemoryHistory({ initialEntries: ['/analisando'] }) },
		)
		const { createRoot } = await import('react-dom/client')
		const raiz = document.createElement('div')
		document.body.appendChild(raiz)
		const root = createRoot(raiz)
		root.render(
			<StrictMode>
				<QueryClientProvider client={queryClient}>
					<RouterProvider router={router} />
				</QueryClientProvider>
			</StrictMode>,
		)
		try {
			await esperarAte(() => raiz.textContent?.includes('Só um instante') ?? false)
			// os efeitos da segunda passada do StrictMode já rodaram quando a tela aparece; um respiro a mais por garantia
			await new Promise(r => setTimeout(r, 50))
			expect(creditos).toBe(1)
		} finally {
			root.unmount()
			raiz.remove()
			// o React agenda o resto da desmontagem; o DOM só sai (afterAll) depois dela
			await new Promise(r => setTimeout(r, 50))
		}
	})
})
