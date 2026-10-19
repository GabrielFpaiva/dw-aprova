import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import type { Cofre } from '../api/cofre'
import type { Api } from '../api/rotasDaApi'
import { Sessao } from '../api/sessao'
import { fluxo } from '../entrada/fluxo'
import { criarRouterDoApp } from './arvore'

/**
 * As rotas montadas de verdade, com o router em memória e a API de mentira: a 05 em `StrictMode` e a `RotaDoCodigo`.
 * O DOM é o do happy-dom, e só neste arquivo: o resto da bateria roda sem `document`.
 *
 * **Um arquivo só monta rotas no DOM.** O scheduler do React guarda o temporizador da primeira janela do happy-dom; num
 * segundo arquivo, com a janela anterior fechada pelo `unregister`, o React não renderiza mais (os dois arquivos
 * passavam sozinhos e falhavam juntos). Teste novo de rota montada entra aqui.
 */
const intervaloOriginal = globalThis.setInterval
beforeAll(() => {
	GlobalRegistrator.register()
	// a espera de 30 s do "Reenviar" corre em milissegundos aqui
	globalThis.setInterval = ((f: () => void) => intervaloOriginal(f, 1)) as typeof setInterval
})
afterAll(async () => {
	globalThis.setInterval = intervaloOriginal
	await new Promise(r => setTimeout(r, 50))
	GlobalRegistrator.unregister()
})
afterEach(() => fluxo.zerar())

const semSessao: Cofre = { ler: async () => null, gravar: async () => {}, apagar: async () => {} }
const comSessao: Cofre = { ler: async () => 'r1', gravar: async () => {}, apagar: async () => {} }

async function esperarAte<T>(achar: () => T | null | undefined, ms = 3_000): Promise<T> {
	const fim = Date.now() + ms
	for (;;) {
		const achado = achar()
		if (achado) return achado
		if (Date.now() > fim) throw new Error('não apareceu a tempo')
		await new Promise(r => setTimeout(r, 10))
	}
}

async function montarNoCodigo() {
	fluxo.aceitar()
	fluxo.identificado('12345678909', {
		situacao: 'CODIGO_ENVIADO',
		desafioId: 'd1',
		destino: 'd***@exemplo.com',
	})
	const pedidos = { verificar: 0, reenviar: 0 }
	const api = {
		verificarCodigo: () => {
			pedidos.verificar++
			return new Promise(() => {})
		},
		reenviar: () => {
			pedidos.reenviar++
			return new Promise(() => {})
		},
	} as unknown as Api
	const queryClient = new QueryClient()
	const router = criarRouterDoApp(
		{ queryClient, sessao: new Sessao(semSessao, async () => ({ token: 't', refreshToken: 'r' })), api },
		{ history: createMemoryHistory({ initialEntries: ['/codigo'] }) },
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
	const botao = (rotulo: string) =>
		[...raiz.querySelectorAll('button')].find(b => b.textContent?.trim() === rotulo) as
			| HTMLButtonElement
			| undefined
	const reenviar = await esperarAte(() => botao('Reenviar código'))
	const campo = raiz.querySelector('input[aria-label="Código de 6 números"]') as HTMLInputElement
	Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(campo, '123456')
	campo.dispatchEvent(new Event('input', { bubbles: true }))
	const entrar = await esperarAte(() => {
		const b = botao('Entrar')
		return b && b.getAttribute('aria-disabled') !== 'true' ? b : null
	})
	const desmontar = async () => {
		root.unmount()
		raiz.remove()
		await new Promise(r => setTimeout(r, 20))
	}
	return { pedidos, entrar, reenviar, desmontar }
}

const assentar = () => new Promise(r => setTimeout(r, 30))

describe('04.2 · Código (RotaDoCodigo): "Entrar" e "Reenviar" no mesmo tick', () => {
	it('"Entrar" primeiro: um pedido só (o de entrar); "Entrar" gira e "Reenviar" fica sem ação', async () => {
		const t = await montarNoCodigo()
		try {
			t.entrar.click()
			t.reenviar.click()
			await assentar()
			expect(t.pedidos).toEqual({ verificar: 1, reenviar: 0 })
			expect(t.entrar.getAttribute('aria-busy')).toBe('true')
			expect(t.reenviar.getAttribute('aria-disabled')).toBe('true')
			expect(t.reenviar.getAttribute('aria-busy')).toBeNull()
		} finally {
			await t.desmontar()
		}
	})

	it('"Reenviar" primeiro: um pedido só (o reenvio); "Reenviar" gira e "Entrar" fica sem ação', async () => {
		const t = await montarNoCodigo()
		try {
			t.reenviar.click()
			t.entrar.click()
			await assentar()
			expect(t.pedidos).toEqual({ verificar: 0, reenviar: 1 })
			expect(t.reenviar.getAttribute('aria-busy')).toBe('true')
			expect(t.entrar.getAttribute('aria-disabled')).toBe('true')
			expect(t.entrar.getAttribute('aria-busy')).toBeNull()
		} finally {
			await t.desmontar()
		}
	})
})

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
			{ queryClient, sessao: new Sessao(comSessao, async () => ({ token: 't', refreshToken: 'r2' })), api },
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
			await esperarAte(() => raiz.textContent?.includes('Só um instante'))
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
