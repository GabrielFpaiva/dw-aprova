import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import type { Cofre } from '../api/cofre'
import { ErroDaApi } from '../api/erros'
import type { Api } from '../api/rotasDaApi'
import { Sessao } from '../api/sessao'
import { CHAVES } from '../contexto'
import { fluxo } from '../entrada/fluxo'
import type { FuncoesDeEnvio } from '../lib/envio'
import { EnvioDeArquivo } from '../ui/EnvioDeArquivo'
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

describe('as abas da 31 (Minha compra e Perfil)', () => {
	async function montarEm(caminho: string, api: Api, cofre: Cofre = comSessao) {
		const queryClient = new QueryClient()
		const router = criarRouterDoApp(
			{ queryClient, sessao: new Sessao(cofre, async () => ({ token: 't', refreshToken: 'r' })), api },
			{ history: createMemoryHistory({ initialEntries: [caminho] }) },
		)
		const { createRoot } = await import('react-dom/client')
		const raiz = document.createElement('div')
		document.body.appendChild(raiz)
		const root = createRoot(raiz)
		root.render(
			<QueryClientProvider client={queryClient}>
				<RouterProvider router={router} />
			</QueryClientProvider>,
		)
		const desmontar = async () => {
			root.unmount()
			raiz.remove()
			await new Promise(r => setTimeout(r, 50))
		}
		return { raiz, router, queryClient, desmontar }
	}

	it('a Minha compra sem negociação mostra o interesse enviado, com a aba marcada', async () => {
		const api = {
			obterNegociacao: () => Promise.reject(new ErroDaApi(404, 'NEGOCIACAO_NAO_ENCONTRADA')),
			obterInteresse: async () => ({
				empreendimentoId: 'e1',
				empreendimentoNome: 'Residencial Jardim Sul',
				bairro: 'Mangabeira',
				enviadoEm: '2026-10-18T12:00:00.000Z',
			}),
			obterEmpreendimento: async () => ({ empreendimento: { galeria: [] } }),
		} as unknown as Api
		const { raiz, desmontar } = await montarEm('/minha-compra', api)
		try {
			await esperarAte(() => raiz.textContent?.includes('Interesse enviado em 18/10'))
			expect(raiz.querySelector('[aria-current="page"]')?.textContent).toContain('Minha compra')
		} finally {
			await desmontar()
		}
	})

	it('o "Sair" do Perfil encerra na API com o refresh do cofre e volta à abertura, mesmo com a API recusando', async () => {
		let guardado: string | null = 'r-do-cofre'
		const cofre: Cofre = {
			ler: async () => guardado,
			gravar: async v => {
				guardado = v
			},
			apagar: async () => {
				guardado = null
			},
		}
		const encerrados: string[] = []
		const api = {
			obterMeusDados: async () => ({
				nome: 'Maria de Souza',
				cpfMascarado: '***.982.247-**',
				email: null,
				telefone: null,
				renda: null,
			}),
			encerrarSessao: async (r: string) => {
				encerrados.push(r)
				throw new ErroDaApi(401, 'SESSAO_INVALIDA')
			},
		} as unknown as Api
		const { raiz, router, desmontar } = await montarEm('/perfil', api, cofre)
		try {
			await esperarAte(() => raiz.textContent?.includes('***.982.247-**'))
			const sair = await esperarAte(() =>
				[...raiz.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Sair'),
			)
			sair.click()
			await esperarAte(() => router.state.location.pathname === '/abertura')
			expect(encerrados).toEqual(['r-do-cofre'])
			expect(guardado).toBeNull()
		} finally {
			await desmontar()
		}
	})

	describe('20.1 · Meus documentos', () => {
		const NEGOCIACAO = {
			id: 'n1',
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			empreendimentoId: null,
			preferenciaAndar: 'TERREO',
			unidadeId: null,
			bloco: null,
			numero: null,
			valor: null,
			corretor: { primeiroNome: 'Ana', whatsapp: '83999124477' },
			atualizadoEm: null,
		}
		const FALTA = { tipo: 'CERTIDAO_NASCIMENTO', situacao: 'FALTA', documentoId: null, enviaPeloApp: true }
		const naoAchou = (codigo: string) => () => Promise.reject(new ErroDaApi(404, codigo))
		const comNegociacao = {
			obterNegociacao: async () => NEGOCIACAO,
			obterFinanciamento: naoAchou('PROCESSO_NAO_ENCONTRADO'),
		}
		const escolherArquivo = (raiz: HTMLElement) => {
			const campo = raiz.querySelector('input[type="file"]') as HTMLInputElement
			const pdf = new File([new TextEncoder().encode('%PDF-1.4')], 'certidao.pdf', {
				type: 'application/pdf',
			})
			Object.defineProperty(campo, 'files', { value: [pdf], configurable: true })
			campo.dispatchEvent(new Event('change', { bubbles: true }))
		}

		it('"Documentos" da 20 abre a 20.1, e a seta volta à Minha compra sem empilhar', async () => {
			const api = {
				...comNegociacao,
				listarMeusDocumentos: async () => ({ itens: [FALTA] }),
			} as unknown as Api
			const { raiz, router, desmontar } = await montarEm('/minha-compra', api)
			try {
				const documentos = await esperarAte(() =>
					[...raiz.querySelectorAll('button')].find(b => b.textContent?.includes('Documentos')),
				)
				documentos.click()
				await esperarAte(() => raiz.textContent?.includes('Certidão de nascimento'))
				expect(router.state.location.pathname).toBe('/minha-compra/documentos')
				;(raiz.querySelector('button[aria-label="Voltar"]') as HTMLButtonElement).click()
				await esperarAte(() => router.state.location.pathname === '/minha-compra')
				expect(router.history.length).toBe(2)
			} finally {
				await desmontar()
			}
		})

		/** I4: a lista de uma negociação que acabou volta à Minha compra, que relê e diz o que há. */
		it('a lista que responde 404 (negociação encerrada) volta à Minha compra, no lugar da 20.1', async () => {
			const api = {
				obterNegociacao: naoAchou('NEGOCIACAO_NAO_ENCONTRADA'),
				obterInteresse: naoAchou('INTERESSE_NAO_ENCONTRADO'),
				listarMeusDocumentos: naoAchou('NEGOCIACAO_NAO_ENCONTRADA'),
			} as unknown as Api
			const { raiz, router, desmontar } = await montarEm('/minha-compra/documentos', api)
			try {
				await esperarAte(() => router.state.location.pathname === '/minha-compra')
				await esperarAte(() => raiz.textContent?.includes('Ver apartamentos'))
			} finally {
				await desmontar()
			}
		})

		/** I4: o 409 que se repete não fica num "tente de novo": o texto do código, e a lista relida. */
		it('a recusa do envio (tipo que deixou de ser pedido) mostra o texto do código e relê a lista', async () => {
			const api = {
				...comNegociacao,
				listarMeusDocumentos: async () => ({ itens: [FALTA] }),
				iniciarEnvioDaLeva: () => Promise.reject(new ErroDaApi(409, 'TIPO_NAO_EXIGIDO')),
			} as unknown as Api
			const { raiz, queryClient, desmontar } = await montarEm('/minha-compra/documentos', api)
			try {
				await esperarAte(() => raiz.querySelector('input[type="file"]'))
				escolherArquivo(raiz)
				const alerta = await esperarAte(() => raiz.querySelector('[role="alert"]'))
				expect(alerta.textContent).toContain('Esse documento não é mais pedido.')
				await esperarAte(() => queryClient.getQueryState(CHAVES.meusDocumentos)?.dataUpdateCount === 2)
			} finally {
				await desmontar()
			}
		})

		it('o envio que dá certo relê a lista e a Minha compra (o "Falta 1" da 20)', async () => {
			const tipos: string[] = []
			const api = {
				...comNegociacao,
				listarMeusDocumentos: async () => ({ itens: [FALTA] }),
				iniciarEnvioDaLeva: async (p: { tipo: string }) => {
					tipos.push(p.tipo)
					return { documentoId: 'd1', uploadUrl: 'data:,', expiresAt: '' }
				},
				confirmarEnvioDaLeva: async () => ({ situacao: 'AGUARDANDO_REVISAO' }),
			} as unknown as Api
			const { raiz, queryClient, desmontar } = await montarEm('/minha-compra/documentos', api)
			try {
				await esperarAte(() => raiz.querySelector('input[type="file"]'))
				escolherArquivo(raiz)
				await esperarAte(() => queryClient.getQueryState(CHAVES.meusDocumentos)?.dataUpdateCount === 2)
				// o tipo que a API mandou, nunca um fixo no app (#297)
				expect(tipos).toEqual(['CERTIDAO_NASCIMENTO'])
				expect(queryClient.getQueryState(CHAVES.minhaCompra)?.dataUpdateCount).toBeGreaterThanOrEqual(2)
			} finally {
				await desmontar()
			}
		})

		/** Review da #303: aberta direto, a lista chega antes da negociação; a DW não aparece no lugar do corretor. */
		it('o botão do corretor espera a negociação: sem ela, nenhum "Falar com a DW"', async () => {
			const api = {
				obterNegociacao: () => new Promise(() => {}),
				listarMeusDocumentos: async () => ({
					itens: [{ tipo: 'RG_CPF', situacao: 'DEVOLVIDO', documentoId: 'd9', enviaPeloApp: false }],
				}),
			} as unknown as Api
			const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
			try {
				await esperarAte(() => raiz.textContent?.includes('Documento de identidade'))
				await assentar()
				expect([...raiz.querySelectorAll('a')].some(a => a.textContent?.startsWith('Falar com'))).toBe(false)
			} finally {
				await desmontar()
			}
		})

		/** Review da #303 (spec da 31): o devolvido manda falar com o corretor, e o texto leva ao WhatsApp dele. */
		it('o devolvido que vai pelo app leva ao WhatsApp do corretor junto do "Enviar de novo"', async () => {
			const api = {
				...comNegociacao,
				listarMeusDocumentos: async () => ({
					itens: [
						{ tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'DEVOLVIDO', documentoId: 'd2', enviaPeloApp: true },
					],
				}),
			} as unknown as Api
			const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
			try {
				const link = await esperarAte(() =>
					[...raiz.querySelectorAll('a')].find(a => a.textContent === 'Seu corretor explica o motivo.'),
				)
				expect(link.getAttribute('href')).toBe('https://wa.me/5583999124477')
				expect([...raiz.querySelectorAll('button')].some(b => b.textContent === 'Enviar de novo')).toBe(true)
			} finally {
				await desmontar()
			}
		})

		/** Review da #303 (I1): com dois contracheques, um envio por vez; o segundo não desmonta no meio do primeiro. */
		it('dois contracheques: com um envio no ar, o botão do outro fica sem ação', async () => {
			const vaga = { tipo: 'CONTRACHEQUE', situacao: 'FALTA', documentoId: null, enviaPeloApp: true }
			const api = {
				...comNegociacao,
				listarMeusDocumentos: async () => ({ itens: [vaga, vaga] }),
				iniciarEnvioDaLeva: () => new Promise(() => {}),
			} as unknown as Api
			const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
			try {
				await esperarAte(() => raiz.querySelectorAll('input[type="file"]').length === 2)
				escolherArquivo(raiz)
				await esperarAte(() => raiz.querySelector('[aria-busy="true"]'))
				await esperarAte(
					() => raiz.querySelectorAll('li button')[1]?.getAttribute('aria-disabled') === 'true',
				)
				expect(raiz.querySelectorAll('li button')[0]?.getAttribute('aria-disabled')).toBeNull()
			} finally {
				await desmontar()
			}
		})

		/** Review da #303: o fim do envio de outro tipo relê a lista, e a linha com o envio no ar não desmonta. */
		it('com o contracheque devolvido enviando, o fim do comprovante não desmonta a linha dele', async () => {
			const itens = [
				{ tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'FALTA', documentoId: null, enviaPeloApp: true },
				{ tipo: 'CONTRACHEQUE', situacao: 'DEVOLVIDO', documentoId: 'd7', enviaPeloApp: true },
			]
			let leituras = 0
			const api = {
				...comNegociacao,
				listarMeusDocumentos: async () => {
					leituras++
					// no meio do envio, o devolvido volta como vaga sem documento (`ENVIANDO`)
					return {
						itens: leituras > 2 ? [itens[0], { ...itens[1], situacao: 'FALTA', documentoId: null }] : itens,
					}
				},
				iniciarEnvioDaLeva: (p: { tipo: string }) =>
					p.tipo === 'CONTRACHEQUE'
						? new Promise(() => {})
						: Promise.resolve({ documentoId: 'd8', uploadUrl: 'data:,', expiresAt: '' }),
				confirmarEnvioDaLeva: async () => ({ situacao: 'AGUARDANDO_REVISAO' }),
			} as unknown as Api
			const { raiz, queryClient, desmontar } = await montarEm('/minha-compra/documentos', api)
			const escolherNa = (i: number) => {
				const campo = raiz.querySelectorAll('input[type="file"]')[i] as HTMLInputElement
				const pdf = new File([new TextEncoder().encode('%PDF-1.4')], 'doc.pdf', { type: 'application/pdf' })
				Object.defineProperty(campo, 'files', { value: [pdf], configurable: true })
				campo.dispatchEvent(new Event('change', { bubbles: true }))
			}
			try {
				await esperarAte(() => raiz.querySelectorAll('input[type="file"]').length === 2)
				escolherNa(1)
				await esperarAte(() => raiz.querySelector('[aria-busy="true"]'))
				const antes = queryClient.getQueryState(CHAVES.meusDocumentos)?.dataUpdateCount ?? 0
				escolherNa(0)
				await esperarAte(
					() => (queryClient.getQueryState(CHAVES.meusDocumentos)?.dataUpdateCount ?? 0) > antes,
				)
				await assentar()
				expect(raiz.querySelector('[aria-busy="true"]')?.textContent).toBe('Enviando…')
			} finally {
				await desmontar()
			}
		})

		/** Ruling I8: a identidade devolvida volta pelo corretor; a linha não tem envio. */
		it('a identidade devolvida leva ao WhatsApp do corretor, sem envio pelo app', async () => {
			const api = {
				...comNegociacao,
				listarMeusDocumentos: async () => ({
					itens: [{ tipo: 'RG_CPF', situacao: 'DEVOLVIDO', documentoId: 'd9', enviaPeloApp: false }],
				}),
			} as unknown as Api
			const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
			try {
				const link = await esperarAte(() =>
					[...raiz.querySelectorAll('a')].find(a => a.textContent === 'Falar com o corretor'),
				)
				expect(link.getAttribute('href')).toBe('https://wa.me/5583999124477')
				expect(raiz.querySelector('input[type="file"]')).toBeNull()
			} finally {
				await desmontar()
			}
		})
	})

	/** M1 da revisão do plano da 31: a Minha compra lida antes do interesse não pode abrir velha depois dele. */
	it('o interesse enviado invalida a Minha compra que já estava no cache', async () => {
		const api = { registrarInteresse: async () => ({ id: 'i1' }) } as unknown as Api
		const queryClient = new QueryClient()
		queryClient.setQueryData(CHAVES.minhaCompra, { tipo: 'vazia' })
		const router = criarRouterDoApp(
			{ queryClient, sessao: new Sessao(comSessao, async () => ({ token: 't', refreshToken: 'r' })), api },
			{ history: createMemoryHistory({ initialEntries: ['/imoveis/e1/interesse'] }) },
		)
		const { createRoot } = await import('react-dom/client')
		const raiz = document.createElement('div')
		document.body.appendChild(raiz)
		const root = createRoot(raiz)
		root.render(
			<QueryClientProvider client={queryClient}>
				<RouterProvider router={router} />
			</QueryClientProvider>,
		)
		try {
			const terreo = await esperarAte(() => raiz.querySelector<HTMLInputElement>('input[value="TERREO"]'))
			terreo.click()
			const enviar = await esperarAte(() =>
				[...raiz.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Enviar interesse'),
			)
			enviar.click()
			await esperarAte(() => raiz.textContent?.includes('Voltar aos imóveis'))
			expect(queryClient.getQueryState(CHAVES.minhaCompra)?.isInvalidated).toBe(true)
		} finally {
			root.unmount()
			raiz.remove()
			await new Promise(r => setTimeout(r, 50))
		}
	})
})

/**
 * O envio de arquivo (task 29, frente 4; a 31 reusa), montado com o `QueryClient` como o `main.tsx` o monta: a sessão
 * que cai no envio vai ao `MutationCache` (revisão do plano, J5), e a trava segura a segunda escolha no mesmo tick.
 */
describe('EnvioDeArquivo', () => {
	const pdf = () => new File([new TextEncoder().encode('%PDF-1.4')], 'rg.pdf', { type: 'application/pdf' })

	async function montarEnvio(funcoes: FuncoesDeEnvio) {
		const errosDaMutacao: unknown[] = []
		const errosAvisados: unknown[] = []
		let concluidos = 0
		const queryClient = new QueryClient({
			mutationCache: new MutationCache({ onError: e => void errosDaMutacao.push(e) }),
		})
		const { createRoot } = await import('react-dom/client')
		const raiz = document.createElement('div')
		document.body.appendChild(raiz)
		const root = createRoot(raiz)
		root.render(
			<StrictMode>
				<QueryClientProvider client={queryClient}>
					<EnvioDeArquivo
						rotulo="Enviar"
						funcoes={funcoes}
						aoConcluir={() => {
							concluidos++
						}}
						aoErro={e => void errosAvisados.push(e)}
					/>
				</QueryClientProvider>
			</StrictMode>,
		)
		const campo = await esperarAte(() => raiz.querySelector('input[type="file"]') as HTMLInputElement | null)
		const escolher = (arquivo: File) => {
			Object.defineProperty(campo, 'files', { value: [arquivo], configurable: true })
			campo.dispatchEvent(new Event('change', { bubbles: true }))
		}
		const desmontar = async () => {
			root.unmount()
			raiz.remove()
			await new Promise(r => setTimeout(r, 20))
		}
		return { raiz, escolher, errosDaMutacao, errosAvisados, concluidos: () => concluidos, desmontar }
	}

	it('duas escolhas no mesmo tick: um envio só, e o botão gira sem desligar', async () => {
		let iniciados = 0
		const t = await montarEnvio({
			iniciar: () => {
				iniciados++
				return new Promise(() => {})
			},
			confirmar: async () => {},
		})
		try {
			t.escolher(pdf())
			t.escolher(pdf())
			await assentar()
			expect(iniciados).toBe(1)
			const botao = t.raiz.querySelector('button') as HTMLButtonElement
			expect(botao.getAttribute('aria-busy')).toBe('true')
			expect(botao.disabled).toBe(false)
		} finally {
			await t.desmontar()
		}
	})

	it('a sessão que caiu vai ao MutationCache (a abertura com o aviso), sem erro na linha (J5)', async () => {
		const t = await montarEnvio({
			iniciar: async () => {
				throw new ErroDaApi(401, 'SESSAO_INVALIDA')
			},
			confirmar: async () => {},
		})
		try {
			t.escolher(pdf())
			await esperarAte(() => t.errosDaMutacao.length > 0)
			expect((t.errosDaMutacao[0] as ErroDaApi).codigo).toBe('SESSAO_INVALIDA')
			await assentar()
			expect(t.raiz.querySelector('[role="alert"]')).toBeNull()
			expect(t.concluidos()).toBe(0)
			expect(t.errosAvisados).toEqual([])
		} finally {
			await t.desmontar()
		}
	})

	it('o arquivo que não chegou mostra o texto do código, e o envio que dá certo avisa quem usa', async () => {
		let confirmacoes = 0
		const t = await montarEnvio({
			iniciar: async () => ({ documentoId: 'd1', uploadUrl: 'data:,' }),
			confirmar: async () => {
				confirmacoes++
				if (confirmacoes === 1) throw new ErroDaApi(409, 'DOCUMENTO_NAO_ENVIADO')
			},
		})
		try {
			t.escolher(pdf())
			const alerta = await esperarAte(() => t.raiz.querySelector('[role="alert"]'))
			expect(alerta.textContent).toContain('O arquivo não chegou.')
			// quem usa pode reagir ao código (a 31-E relê a lista)
			expect(t.errosAvisados.map(e => (e as ErroDaApi).codigo)).toEqual(['DOCUMENTO_NAO_ENVIADO'])
			t.escolher(pdf())
			await esperarAte(() => t.concluidos() === 1)
			expect(t.raiz.querySelector('[role="alert"]')).toBeNull()
		} finally {
			await t.desmontar()
		}
	})
})
