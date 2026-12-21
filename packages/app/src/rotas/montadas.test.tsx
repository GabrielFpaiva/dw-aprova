import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import {
	MutationCache,
	onlineManager,
	QueryCache,
	QueryClient,
	QueryClientProvider,
} from '@tanstack/react-query'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { type Cofre, ErroDoCofre } from '../api/cofre'
import { ErroDaApi, ErroDeRede } from '../api/erros'
import type { Api } from '../api/rotasDaApi'
import { Sessao } from '../api/sessao'
import { CHAVES, type Contexto } from '../contexto'
import { fluxo } from '../entrada/fluxo'
import { CAMERA_NEGADA } from '../identidade/conferencia'
import type { ConferidorDeRosto, Selfie as SelfieMedida } from '../identidade/human'
import { type CaixaDeAvisos, criarCaixaDeAvisos, naoLidos } from '../lib/avisos'
import type { FuncoesDeEnvio } from '../lib/envio'
import { criarAoErroDeSessao } from '../lib/sessaoCaiu'
import type { Push } from '../push/push'
import { EnvioDeArquivo } from '../ui/EnvioDeArquivo'
import { criarRouterDoApp } from './arvore'

/**
 * As rotas montadas de verdade, com o router em memória e a API de mentira: a 05 em `StrictMode` e a `RotaDoCodigo`.
 * O DOM é o do happy-dom, e só neste arquivo: o resto da bateria roda sem `document`.
 *
 * **Teste novo de rota montada entra aqui.** Outro arquivo pode montar no DOM (a `Abertura.test.tsx` monta), porque o
 * `tests/setup.ts` importa o React DOM antes de todos; sem ele, o resultado dependia de qual arquivo rodava primeiro.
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
afterEach(() => {
	fluxo.zerar()
	// o "sem rede" de um teste que vazasse pausaria as queries dos seguintes
	onlineManager.setOnline(true)
})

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

/**
 * Monta o app numa rota, com sessão, a API de mentira e o que mais o contexto precisar (frente 4). O `QueryClient` é
 * o do `main.tsx`: a sessão que cai, numa leitura ou numa escrita, leva à abertura com o aviso (J5).
 */
async function montar(
	api: Api,
	caminho: string,
	extra: Partial<Contexto> = {},
	/** O que o cache já tem antes de a rota montar (a leitura que outra rota deixou em erro, por exemplo). */
	antes?: (queryClient: QueryClient) => Promise<void>,
) {
	const aoErro = (erro: unknown) => aoErroDeSessao(erro)
	const queryClient = new QueryClient({
		queryCache: new QueryCache({ onError: aoErro }),
		mutationCache: new MutationCache({ onError: aoErro }),
		defaultOptions: { queries: { retry: false } },
	})
	await antes?.(queryClient)
	const router = criarRouterDoApp(
		{
			queryClient,
			sessao: new Sessao(comSessao, async () => ({ token: 't', refreshToken: 'r' })),
			api,
			...extra,
		},
		{ history: createMemoryHistory({ initialEntries: [caminho] }) },
	)
	const aoErroDeSessao = criarAoErroDeSessao({
		queryClient,
		irParaAbertura: () =>
			void router.navigate({ to: '/abertura', search: { aviso: 'sessao' }, replace: true }),
	})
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
	const desmontar = async () => {
		root.unmount()
		raiz.remove()
		await new Promise(r => setTimeout(r, 20))
	}
	return { router, desmontar }
}

const botaoPorNome = (rotulo: string) =>
	[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === rotulo) as
		| HTMLButtonElement
		| undefined
/** A faixa do explorar começa fechada, só com o ícone: abre antes de ler o texto ou usar a ação dela. */
const abrirFaixa = async () =>
	(
		await esperarAte(() =>
			document.querySelector<HTMLButtonElement>('button[aria-label="Aviso sobre a sua pré-aprovação"]'),
		)
	).click()
/** A caixa de marcar pelo texto do `label` que a envolve (é assim que o leitor de tela a anuncia). */
const caixaPorTexto = (texto: RegExp) =>
	[...document.querySelectorAll('input[type="checkbox"]')].find(c =>
		texto.test(c.closest('label')?.textContent ?? ''),
	) as HTMLInputElement | undefined
const naTela = (texto: string) => document.body.textContent?.includes(texto)
/**
 * Vigia o DOM desde agora: `visto()` diz se algum `role="alert"` chegou a ter o texto, mesmo que tenha saído antes da
 * próxima olhada (o aviso de um RTT não escapa entre duas esperas).
 */
function vigiarAlerta(texto: string) {
	let visto = false
	const olhar = () => {
		if ([...document.querySelectorAll('[role="alert"]')].some(a => a.textContent?.includes(texto)))
			visto = true
	}
	const observador = new MutationObserver(olhar)
	observador.observe(document.body, { childList: true, subtree: true, characterData: true })
	olhar()
	return {
		visto: () => {
			olhar()
			return visto
		},
		parar: () => observador.disconnect(),
	}
}
/** O botão de uma opção de renda da 05B, pelo título (o texto do botão traz o apoio junto). */
const opcaoDeRenda = (titulo: string) =>
	[...document.querySelectorAll('button')].find(b => b.textContent?.includes(titulo)) as
		| HTMLButtonElement
		| undefined
/** Escolhe no campo "Seu estado civil" como a pessoa: troca o valor do `select` e dispara o `change`. */
async function escolherEstadoCivil(valor: string) {
	const campo = (await esperarAte(() => document.querySelector('select'))) as HTMLSelectElement
	campo.value = valor
	campo.dispatchEvent(new Event('change', { bubbles: true }))
	// a tela relê o que a escolha libera: o toque na renda de um clique ainda "bloqueado" seria ignorado
	await esperarAte(() => opcaoDeRenda('As duas')?.getAttribute('aria-disabled') !== 'true')
}

describe('identidade no celular (frente 4, spec de 17/11)', () => {
	let desmontar: (() => Promise<void>) | undefined
	afterEach(async () => {
		await desmontar?.()
		desmontar = undefined
	})

	const JORNADA_NA_04A = { estado: 'PODE_CONTINUAR', telaAtual: '04A-identidade-por-que-confirmar' }

	/** O cofre de um teste: a sessão que cai sai dele, como no `cliente.ts` (`semSessao`). */
	function sessaoQueCai() {
		let refresh: string | null = 'r1'
		const sessao = new Sessao(
			{
				ler: async () => refresh,
				gravar: async v => {
					refresh = v
				},
				apagar: async () => {
					refresh = null
				},
			},
			async () => ({ token: 't', refreshToken: 'r' }),
		)
		const cair = async (): Promise<never> => {
			await sessao.sair()
			throw new ErroDaApi(401, 'SESSAO_INVALIDA')
		}
		return { sessao, cair }
	}

	/** A Human de mentira: o que ela "acha" no documento e mede na selfie. */
	function conferidorDeMentira(
		o: {
			rostos?: number
			selfie?: Partial<SelfieMedida>
			similaridade?: number
			naoCarrega?: boolean
			cameraNegada?: boolean
			/** A medição que só termina quando o teste solta (a seta no meio dela). */
			segurar?: boolean
		} = {},
	) {
		const contagem = { carregar: 0, selfies: 0 }
		let soltar: () => void = () => {}
		const conferidor: ConferidorDeRosto = {
			lerDocumento: async () => ({ base64: 'QUJD', previa: '', rostos: o.rostos ?? 1, vetor: [1, 0] }),
			acompanharSelfie: async () => {
				contagem.selfies++
				if (o.cameraNegada) throw Object.assign(new Error('negada'), { name: CAMERA_NEGADA })
				if (o.segurar)
					await new Promise<void>(r => {
						soltar = r
					})
				return { piscou: true, antispoof: 0.8, liveness: 0.99, vetor: [1, 0], ...o.selfie }
			},
			similaridade: () => o.similaridade ?? 0.61,
		}
		const carregar = async () => {
			contagem.carregar++
			if (o.naoCarrega) throw new Error('sem rede')
			return conferidor
		}
		return { carregar, contagem, soltar: () => soltar() }
	}

	async function montarEm(
		caminho: string,
		trocar: Partial<Record<keyof Api, unknown>> = {},
		conferidor = conferidorDeMentira(),
		sessao = sessaoQueCai().sessao,
	) {
		const enviados: Record<string, unknown>[] = []
		const pedidos = { jornada: 0 }
		const api = {
			obterJornada: async () => {
				pedidos.jornada++
				return JORNADA_NA_04A
			},
			vitrine: async () => ({ empreendimentos: [] }),
			registrarIdentidade: async (corpo: Record<string, unknown>) => {
				enviados.push(corpo)
				return { situacao: corpo.resultado }
			},
			...trocar,
		} as unknown as Api
		const montado = await montar(api, caminho, { sessao, conferidor: conferidor.carregar })
		desmontar = montado.desmontar
		return { router: montado.router, pedidos, enviados, conferidor }
	}

	/** Escolhe a foto na galeria da 04B: o `change` do `input` de arquivo, como o seletor do aparelho. */
	async function escolherFoto() {
		const galeria = await esperarAte(() =>
			document.querySelector<HTMLInputElement>('input[type="file"]:not([capture])'),
		)
		Object.defineProperty(galeria, 'files', {
			value: [new File(['x'], 'documento.jpg', { type: 'image/jpeg' })],
			configurable: true,
		})
		galeria.dispatchEvent(new Event('change', { bubbles: true }))
	}

	async function aceitar() {
		;(await esperarAte(() => caixaPorTexto(/Autorizo a DW a usar/))).click()
		;(await esperarAte(() => botaoPorNome('Começar'))).click()
		await esperarAte(() => naTela('Envie seu documento'))
	}

	/** Do aceite da 04A ao "Começar" da selfie: a frente com rosto, o verso e a medição. */
	async function capturar() {
		await aceitar()
		await escolherFoto()
		;(await esperarAte(() => botaoPorNome('Continuar'))).click()
		await esperarAte(() => naTela('Agora o verso'))
		await escolherFoto()
		await esperarAte(() => naTela('Agora uma foto do seu rosto'))
		;(await esperarAte(() => botaoPorNome('Começar'))).click()
	}

	it('sem o aceite, "Começar" não sai da 04A', async () => {
		const { router } = await montarEm('/identidade')
		;(await esperarAte(() => botaoPorNome('Começar'))).click()
		await assentar()
		expect(router.state.location.pathname).toBe('/identidade')
	})

	it('a captura aberta sem o aceite (link direto) volta à 04A', async () => {
		const { router } = await montarEm('/identidade/captura')
		await esperarAte(() => router.state.location.pathname === '/identidade')
		await esperarAte(() => naTela('Agora vamos confirmar que é você'))
	})

	it('confirmado: a 04G na hora, e o corpo leva as notas e as fotos do documento, nunca a selfie', async () => {
		const { enviados } = await montarEm('/identidade')
		await capturar()
		await esperarAte(() => naTela('Identidade confirmada!'))
		expect(enviados).toHaveLength(1)
		expect(Object.keys(enviados[0] ?? {}).sort()).toEqual(['frente', 'resultado', 'scores', 'verso'])
		expect(enviados[0]).toMatchObject({
			resultado: 'CONFIRMADO',
			scores: { similaridade: 0.61, antispoof: 0.8, liveness: 0.99 },
			frente: 'QUJD',
			verso: 'QUJD',
		})
	})

	it('o rosto que não bate: ROSTO_NAO_CONFIRMADO vai à 04H do rosto', async () => {
		const { router, enviados } = await montarEm(
			'/identidade',
			{},
			conferidorDeMentira({ similaridade: 0.31 }),
		)
		await capturar()
		await esperarAte(() => naTela('Não conseguimos confirmar seu rosto'))
		expect(enviados[0]).toMatchObject({ resultado: 'ROSTO_NAO_CONFIRMADO' })
		expect(router.state.location.search).toMatchObject({ motivo: 'rosto' })
	})

	it('o documento que a API não guardou: DOCUMENTO_NAO_CONFIRMADO vai à 04H do documento', async () => {
		const { router } = await montarEm('/identidade', {
			registrarIdentidade: async () => ({ situacao: 'DOCUMENTO_NAO_CONFIRMADO' }),
		})
		await capturar()
		await esperarAte(() => naTela('Não conseguimos ler seu documento'))
		expect(router.state.location.search).toMatchObject({ motivo: 'documento' })
	})

	it('a frente sem rosto: a 04C pede outra foto, e "Refazer a foto" volta à frente', async () => {
		await montarEm('/identidade', {}, conferidorDeMentira({ rostos: 0 }))
		await aceitar()
		await escolherFoto()
		await esperarAte(() => naTela('Não achamos o rosto'))
		expect(botaoPorNome('Continuar')).toBeUndefined()
		;(await esperarAte(() => botaoPorNome('Refazer a foto'))).click()
		await esperarAte(() => naTela('Envie seu documento'))
	})

	it('a etapa que já mudou (outro aparelho decidiu): relê a jornada e vai para onde ela está (Review Focus 3)', async () => {
		let estado = JORNADA_NA_04A
		const { router } = await montarEm('/identidade', {
			obterJornada: async () => estado,
			registrarIdentidade: async () => {
				estado = { estado: 'IDENTIDADE_CONFIRMADA', telaAtual: '13-explorar' }
				throw new ErroDaApi(409, 'TRANSICAO_INVALIDA')
			},
		})
		await capturar()
		await esperarAte(() => router.state.location.pathname === '/explorar')
		expect(document.querySelector('[role="alert"]')).toBeNull()
	})

	it('a identidade desligada no meio: relê a jornada e segue a guarda', async () => {
		let estado = JORNADA_NA_04A
		const { router } = await montarEm('/identidade', {
			obterJornada: async () => estado,
			registrarIdentidade: async () => {
				estado = { estado: 'PODE_CONTINUAR', telaAtual: '13-explorar' }
				throw new ErroDaApi(404, 'PROVA_DE_VIDA_NAO_CONFIGURADA')
			},
		})
		await capturar()
		await esperarAte(() => router.state.location.pathname === '/explorar')
	})

	it('termos de outra versão: pede para atualizar o app (P17)', async () => {
		await montarEm('/identidade', {
			registrarIdentidade: async () => {
				throw new ErroDaApi(422, 'TERMOS_DESATUALIZADOS')
			},
		})
		await capturar()
		await esperarAte(() => naTela('Os termos mudaram. Atualize o aplicativo para continuar.'))
	})

	it('o envio que falha (rede, storage): o erro na 04D, e "Tentar de novo" manda o mesmo resultado, sem medir de novo', async () => {
		let falhar = true
		const enviados: unknown[] = []
		const { conferidor } = await montarEm('/identidade', {
			registrarIdentidade: async (corpo: { resultado: string }) => {
				enviados.push(corpo)
				if (falhar) throw new ErroDaApi(503, 'FALHA_NO_ARMAZENAMENTO')
				return { situacao: corpo.resultado }
			},
		})
		await capturar()
		await esperarAte(() => document.querySelector('[role="alert"]'))
		falhar = false
		;(await esperarAte(() => botaoPorNome('Tentar de novo'))).click()
		await esperarAte(() => naTela('Identidade confirmada!'))
		expect(enviados).toHaveLength(2)
		expect(enviados[1]).toEqual(enviados[0])
		expect(conferidor.contagem.selfies).toBe(1)
	})

	it('a sessão que caiu no envio leva à abertura com o aviso (J5)', async () => {
		const { sessao, cair } = sessaoQueCai()
		const { router } = await montarEm(
			'/identidade',
			{ registrarIdentidade: cair },
			conferidorDeMentira(),
			sessao,
		)
		await capturar()
		await esperarAte(() => router.state.location.pathname === '/abertura')
		expect(router.state.location.search).toMatchObject({ aviso: 'sessao' })
	})

	it('a câmera negada: o aviso de liberar e "Tentar de novo" mede de novo (Review Focus 4)', async () => {
		const { conferidor } = await montarEm('/identidade', {}, conferidorDeMentira({ cameraNegada: true }))
		await capturar()
		await esperarAte(() => naTela('Libere a câmera nas configurações do celular para continuar.'))
		expect(document.querySelector('video')).toBeNull()
		;(await esperarAte(() => botaoPorNome('Tentar de novo'))).click()
		await esperarAte(() => conferidor.contagem.selfies === 2)
	})

	it('os modelos que não carregam: a 04B diz que não carregou, e a próxima foto tenta carregar de novo (Review Focus 5)', async () => {
		const { conferidor } = await montarEm('/identidade', {}, conferidorDeMentira({ naoCarrega: true }))
		await aceitar()
		await escolherFoto()
		await esperarAte(() => naTela('Não carregou. Confira a internet e tente de novo.'))
		const antes = conferidor.contagem.carregar
		await escolherFoto()
		await esperarAte(() => conferidor.contagem.carregar > antes)
	})

	it('a seta no meio da medição: o resultado que chega depois não vai à API nem leva a lugar nenhum (J3)', async () => {
		const conferidor = conferidorDeMentira({ segurar: true })
		const { router, enviados } = await montarEm('/explorar', {}, conferidor)
		await abrirFaixa()
		;(await esperarAte(() => botaoPorNome('Confirmar identidade'))).click()
		await capturar()
		await esperarAte(() => conferidor.contagem.selfies === 1)
		;(
			await esperarAte(() => document.querySelector<HTMLButtonElement>('button[aria-label="Voltar"]'))
		).click()
		await esperarAte(() => router.state.location.pathname === '/explorar')
		conferidor.soltar()
		await assentar()
		expect(enviados).toHaveLength(0)
		expect(router.state.location.pathname).toBe('/explorar')
		expect(router.history.canGoBack()).toBe(false)
	})

	it('a jornada parada na recusa chega pela guarda sem motivo: a 04H do rosto, sem pedir nada à API', async () => {
		await montarEm('/identidade/nao-confirmada')
		await esperarAte(() => naTela('Não conseguimos confirmar seu rosto'))
	})

	it('o explorar aberto pela seta chama de volta à 04A, e a seta da 04A desfaz, sem empilhar (coordenador, 20/10)', async () => {
		const { router } = await montarEm('/explorar')
		await abrirFaixa()
		await esperarAte(() => naTela('Confirme sua identidade para continuar.'))
		;(await esperarAte(() => botaoPorNome('Confirmar identidade'))).click()
		await esperarAte(() => naTela('Agora vamos confirmar que é você'))
		expect(router.state.location.pathname).toBe('/identidade')
		;(
			await esperarAte(() => document.querySelector<HTMLButtonElement>('button[aria-label="Voltar"]'))
		).click()
		await esperarAte(() => router.state.location.pathname === '/explorar')
		await assentar()
		expect(router.history.canGoBack()).toBe(false)
	})

	it('"Tentar de novo" na 04H volta à 04A', async () => {
		const { router } = await montarEm('/identidade/nao-confirmada?motivo=rosto')
		;(await esperarAte(() => botaoPorNome('Tentar de novo'))).click()
		await esperarAte(() => router.state.location.pathname === '/identidade')
		await esperarAte(() => naTela('Agora vamos confirmar que é você'))
	})
})

describe('as abas da 31 (Minha compra e Perfil)', () => {
	async function montarEm(
		caminho: string,
		api: Api,
		cofre: Cofre = comSessao,
		/** O que o cache já tem antes de a rota montar (a lista que outra visita deixou em erro, por exemplo). */
		antes?: (queryClient: QueryClient) => Promise<void>,
	) {
		const queryClient = new QueryClient()
		await antes?.(queryClient)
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

	describe('a Duda', () => {
		const botao = (raiz: HTMLElement, rotulo: string) =>
			[...raiz.querySelectorAll('button')].find(
				b => b.textContent?.trim() === rotulo || b.getAttribute('aria-label') === rotulo,
			)
		const aba = (raiz: HTMLElement, rotulo: string) =>
			[...raiz.querySelectorAll('nav a')].find(a => a.textContent?.trim() === rotulo) as
				| HTMLAnchorElement
				| undefined
		const apiDaDuda = (responder: () => Promise<unknown>, corretor: unknown = null) => {
			const mandadas: unknown[] = []
			const api = {
				situacaoDoChat: async () => ({ ligado: true }),
				conversarNoChat: (p: unknown) => {
					mandadas.push(p)
					return responder()
				},
				obterMeusDados: async () => ({
					nome: 'Carla',
					cpfMascarado: '***',
					telefone: null,
					email: null,
					renda: null,
				}),
				obterMeuPedidoDeExclusao: async () => ({ pedido: null }),
				obterNegociacao: async () => ({ etapa: 'INICIADA', corretor, empreendimentoId: null }),
				obterFinanciamento: async () => {
					throw new ErroDaApi(404, 'PROCESSO_NAO_ENCONTRADO')
				},
				listarMeusDocumentos: async () => ({ itens: [] }),
				encerrarSessao: async () => ({ encerrada: true }),
			} as unknown as Api
			return { api, mandadas }
		}
		const escrever = async (raiz: HTMLElement, texto: string) => {
			const campo = await esperarAte(
				() => raiz.querySelector('input[aria-label="Sua mensagem"]') as HTMLInputElement | null,
			)
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(campo, texto)
			campo.dispatchEvent(new Event('input', { bubbles: true }))
			const enviar = await esperarAte(() => {
				const b = botao(raiz, 'Enviar')
				return b && b.getAttribute('aria-disabled') !== 'true' ? b : null
			})
			enviar.click()
		}

		it('com o chat ligado, a barra tem a aba dela: nada vai antes do "Concordo", e a conversa fica ao trocar de aba', async () => {
			const { api, mandadas } = apiDaDuda(async () => ({
				sessao: 's1',
				respostas: ['Pode.'],
				whatsapp: false,
			}))
			const { raiz, router, desmontar } = await montarEm('/perfil', api)
			const atalho = await esperarAte(() => aba(raiz, 'Duda'))
			atalho.click()
			await esperarAte(() =>
				raiz.textContent?.includes('vão para a Anthropic, uma empresa dos Estados Unidos'),
			)
			expect(raiz.querySelector('input[aria-label="Sua mensagem"]')).toBeNull()
			;(await esperarAte(() => botao(raiz, 'Concordo e quero conversar'))).click()
			await escrever(raiz, 'Posso usar o FGTS?')
			await esperarAte(() => raiz.textContent?.includes('Pode.'))
			expect(mandadas).toEqual([{ texto: 'Posso usar o FGTS?' }])
			aba(raiz, 'Perfil')?.click()
			await esperarAte(() => router.state.location.pathname === '/perfil' && aba(raiz, 'Duda'))
			aba(raiz, 'Duda')?.click()
			await esperarAte(() => raiz.textContent?.includes('Pode.'))
			await desmontar()
		})

		it('no Explorar, a apresentação aparece uma vez por aparelho, e o botão leva à aba dela', async () => {
			localStorage.removeItem('dw.duda.apresentada')
			const { api } = apiDaDuda(async () => ({}))
			const comExplorar = (ligado: boolean) =>
				({
					...api,
					situacaoDoChat: async () => ({ ligado }),
					vitrine: async () => ({ empreendimentos: [] }),
					obterJornada: async () => ({ estado: 'PODE_CONTINUAR', telaAtual: '13-explorar' }),
				}) as unknown as Api

			const desligado = await montarEm('/explorar', comExplorar(false))
			await esperarAte(() => desligado.raiz.textContent?.includes('Todos os apartamentos'))
			await assentar()
			expect(desligado.raiz.textContent).not.toContain('Oi, eu sou a Duda!')
			await desligado.desmontar()

			const primeira = await montarEm('/explorar', comExplorar(true))
			;(await esperarAte(() => botao(primeira.raiz, 'Conversar com a Duda'))).click()
			await esperarAte(() => primeira.router.state.location.pathname === '/duda')
			await esperarAte(() => botao(primeira.raiz, 'Concordo e quero conversar'))
			await primeira.desmontar()

			const segunda = await montarEm('/explorar', comExplorar(true))
			await esperarAte(() => aba(segunda.raiz, 'Compra'))
			await assentar()
			expect(segunda.raiz.textContent).not.toContain('Oi, eu sou a Duda!')
			await segunda.desmontar()
		})

		it('com o chat desligado, a aba não aparece', async () => {
			const { api } = apiDaDuda(async () => ({}))
			const desligada = { ...api, situacaoDoChat: async () => ({ ligado: false }) } as Api
			const { raiz, desmontar } = await montarEm('/perfil', desligada)
			await esperarAte(() => botao(raiz, 'Meus documentos'))
			await assentar()
			expect(aba(raiz, 'Perfil')).toBeDefined()
			expect(aba(raiz, 'Duda')).toBeUndefined()
			await desmontar()
		})

		it('sem resposta da API, o WhatsApp é o do corretor da compra', async () => {
			const { api } = apiDaDuda(
				async () => {
					throw new ErroDeRede()
				},
				{ primeiroNome: 'Ana', whatsapp: '83999124477' },
			)
			const { raiz, desmontar } = await montarEm('/duda', api)
			;(await esperarAte(() => botao(raiz, 'Concordo e quero conversar'))).click()
			await escrever(raiz, 'oi')
			const link = await esperarAte(() =>
				[...raiz.querySelectorAll('a')].find(a => a.getAttribute('aria-label') === 'Continuar no WhatsApp'),
			)
			await esperarAte(() => link.href.startsWith('https://wa.me/5583999124477?text='))
			await desmontar()
		})

		it('o WhatsApp só aparece embaixo da fala da Duda, e a foto dela marca quem fala (Gabriel, 21/12)', async () => {
			const { api } = apiDaDuda(async () => ({
				sessao: 's1',
				respostas: ['Temos sim.', 'Quer ver?'],
				whatsapp: false,
			}))
			const { raiz, desmontar } = await montarEm('/duda', api)
			;(await esperarAte(() => botao(raiz, 'Concordo e quero conversar'))).click()
			await esperarAte(() => raiz.querySelector('[aria-label="Sua mensagem"]'))
			// sem o link fixo do pé: a tela nova não tem WhatsApp nenhum
			expect(raiz.textContent).not.toContain('Falar com uma pessoa no WhatsApp')
			expect([...raiz.querySelectorAll('a')].some(a => a.href.includes('wa.me'))).toBe(false)
			// a abertura é da Duda e leva a foto
			expect(raiz.querySelectorAll('img[src="/mascote/duda-rosto.png"]')).toHaveLength(1)
			await escrever(raiz, 'tem apartamento?')
			await esperarAte(() => raiz.textContent?.includes('Quer ver?'))
			// as duas falas seguidas dela levam uma foto só, como um grupo
			expect(raiz.querySelectorAll('img[src="/mascote/duda-rosto.png"]')).toHaveLength(2)
			await desmontar()
		})

		it('quem saiu da conta enquanto a Duda pensava não deixa a resposta para a próxima pessoa', async () => {
			let responder: (r: unknown) => void = () => {}
			const { api } = apiDaDuda(
				() =>
					new Promise(r => {
						responder = r
					}),
			)
			const { raiz, queryClient, desmontar } = await montarEm('/duda', api)
			;(await esperarAte(() => botao(raiz, 'Concordo e quero conversar'))).click()
			await escrever(raiz, 'pergunta de quem saiu')
			await esperarAte(() => raiz.textContent?.includes('A Duda está escrevendo'))
			queryClient.clear()
			responder({ sessao: 's1', respostas: ['resposta de quem saiu'], whatsapp: false })
			await assentar()
			expect(JSON.stringify(queryClient.getQueryData(CHAVES.duda) ?? null)).not.toContain('de quem saiu')
			await desmontar()
		})
	})

	/** O Keystore que não abre mais (revisão final de 24/11): o cliente nunca fica sem caminho até o CPF. */
	const cofreQuebrado: Cofre = {
		ler: async () => {
			throw new ErroDoCofre()
		},
		gravar: async () => {},
		apagar: async () => {},
	}

	it('cofre que não lê: a abertura abre, e o caminho do CPF segue alcançável', async () => {
		const { desmontar } = await montarEm('/abertura', {} as Api, cofreQuebrado)
		await esperarAte(() => naTela('Sua casa começa aqui'))
		await desmontar()
	})

	it('cofre que não lê numa rota com sessão: a tela de erro oferece "Entrar de novo", não um "Tentar" que repete', async () => {
		const { desmontar } = await montarEm('/perfil', {} as Api, cofreQuebrado)
		await esperarAte(() => naTela('Entrar de novo'))
		expect(naTela('Tentar de novo')).toBe(false)
		await desmontar()
	})

	/** Review 2 da D (classe): query com dado em cache cuja releitura falha não lança no render; o dado fica na tela. */
	it('o explorar com dado em cache, cuja releitura da vitrine e da jornada falha, segue com o dado', async () => {
		let derruba = false
		const api = {
			obterJornada: async () => {
				if (derruba) throw new ErroDaApi(500, 'ERRO_INTERNO')
				return { estado: 'CONTA_CRIADA', telaAtual: '13-explorar' }
			},
			vitrine: async () => {
				if (derruba) throw new ErroDaApi(500, 'ERRO_INTERNO')
				return {
					empreendimentos: [
						{
							id: 'e1',
							nome: 'Residencial Jardim Sul',
							bairro: 'Mangabeira',
							cidade: 'João Pessoa',
							uf: 'PB',
							fotos: [],
							quartos: { de: 2, ate: 3 },
							metragem: { de: 40, ate: 55 },
						},
					],
				}
			},
		} as unknown as Api
		const { raiz, queryClient, desmontar } = await montarEm('/explorar', api)
		try {
			await esperarAte(() => raiz.textContent?.includes('Residencial Jardim Sul'))
			derruba = true
			await queryClient
				.fetchQuery({ queryKey: CHAVES.vitrine, queryFn: () => api.vitrine(), staleTime: 0, retry: false })
				.catch(() => {})
			await queryClient
				.fetchQuery({
					queryKey: CHAVES.jornada,
					queryFn: () => api.obterJornada(),
					staleTime: 0,
					retry: false,
				})
				.catch(() => {})
			await assentar()
			expect(queryClient.getQueryState(CHAVES.vitrine)?.status).toBe('error')
			expect(queryClient.getQueryState(CHAVES.jornada)?.status).toBe('error')
			expect(raiz.textContent).toContain('Residencial Jardim Sul')
		} finally {
			await desmontar()
		}
	})

	it('o detalhe do imóvel com dado em cache, cuja releitura falha, segue com o dado', async () => {
		let derruba = false
		const api = {
			obterEmpreendimento: async () => {
				if (derruba) throw new ErroDaApi(500, 'ERRO_INTERNO')
				return {
					empreendimento: {
						id: 'e1',
						nome: 'Residencial Jardim Sul',
						endereco: {
							logradouro: 'Rua A',
							numero: '1',
							bairro: 'Mangabeira',
							cidade: 'João Pessoa',
							uf: 'PB',
							cep: '58000000',
						},
						descricao: 'Um prédio.',
						caracteristicas: [],
						galeria: [],
						galeriaChaves: [],
						publicado: true,
						valor: null,
					},
				}
			},
			obterJornada: async () => ({ estado: 'CONTA_CRIADA', telaAtual: '13-explorar' }),
			vitrine: async () => ({ empreendimentos: [] }),
		} as unknown as Api
		const { raiz, queryClient, desmontar } = await montarEm('/imoveis/e1', api)
		try {
			await esperarAte(() => raiz.textContent?.includes('Residencial Jardim Sul'))
			derruba = true
			await queryClient
				.fetchQuery({
					queryKey: CHAVES.imovel('e1'),
					queryFn: () => api.obterEmpreendimento('e1'),
					staleTime: 0,
					retry: false,
				})
				.catch(() => {})
			await assentar()
			expect(queryClient.getQueryState(CHAVES.imovel('e1'))?.status).toBe('error')
			expect(raiz.textContent).toContain('Residencial Jardim Sul')
		} finally {
			await desmontar()
		}
	})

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

	describe('Perfil · excluir a conta (Apple 5.1.1(v))', () => {
		const DADOS = { nome: 'Maria', cpfMascarado: '***.982.247-**', email: null, telefone: null, renda: null }
		const botao = (raiz: HTMLElement, texto: string) =>
			[...raiz.querySelectorAll('button')].find(b => b.textContent?.trim() === texto)
		const cofreCom = (inicial: string) => {
			let guardado: string | null = inicial
			const cofre: Cofre = {
				ler: async () => guardado,
				gravar: async v => {
					guardado = v
				},
				apagar: async () => {
					guardado = null
				},
			}
			return { cofre, guardado: () => guardado }
		}

		it('em duas etapas: abre o pedido na API, encerra a sessão e volta à abertura', async () => {
			const { cofre, guardado } = cofreCom('r-do-cofre')
			const chamadas: string[] = []
			const api = {
				obterMeusDados: async () => DADOS,
				obterMeuPedidoDeExclusao: async () => ({ pedido: null }),
				pedirExclusaoDaConta: async () => {
					chamadas.push('pedido')
					return { pedidoId: 'p1', situacao: 'RECEBIDO' }
				},
				encerrarSessao: async (r: string) => {
					chamadas.push(`encerrar ${r}`)
					return { encerrada: true }
				},
			} as unknown as Api
			const { raiz, router, desmontar } = await montarEm('/perfil', api, cofre)
			try {
				const excluir = await esperarAte(() => botao(raiz, 'Excluir minha conta e dados'))
				excluir.click()
				const confirmar = await esperarAte(() => botao(raiz, 'Confirmar pedido de exclusão'))
				expect(chamadas).toEqual([])
				confirmar.click()
				await esperarAte(() => router.state.location.pathname === '/abertura')
				expect(chamadas).toEqual(['pedido', 'encerrar r-do-cofre'])
				expect(guardado()).toBeNull()
			} finally {
				await desmontar()
			}
		})

		it('se a API recusa o pedido, a sessão fica e o erro aparece', async () => {
			const { cofre, guardado } = cofreCom('r-do-cofre')
			const api = {
				obterMeusDados: async () => DADOS,
				obterMeuPedidoDeExclusao: async () => ({ pedido: null }),
				pedirExclusaoDaConta: async () => {
					throw new ErroDaApi(500, 'ERRO_INTERNO')
				},
			} as unknown as Api
			const { raiz, router, desmontar } = await montarEm('/perfil', api, cofre)
			try {
				;(await esperarAte(() => botao(raiz, 'Excluir minha conta e dados'))).click()
				;(await esperarAte(() => botao(raiz, 'Confirmar pedido de exclusão'))).click()
				await esperarAte(() => raiz.querySelector('[role="alert"]'))
				expect(router.state.location.pathname).toBe('/perfil')
				expect(guardado()).toBe('r-do-cofre')
			} finally {
				await desmontar()
			}
		})

		it('com pedido aberto, o Perfil mostra o estado e não oferece o botão', async () => {
			const api = {
				obterMeusDados: async () => DADOS,
				obterMeuPedidoDeExclusao: async () => ({
					pedido: { pedidoId: 'p1', situacao: 'EM_ANALISE', recebidoEm: '2026-11-20', venceEm: '2026-12-05' },
				}),
			} as unknown as Api
			const { raiz, desmontar } = await montarEm('/perfil', api)
			try {
				await esperarAte(() => raiz.textContent?.includes('Em análise'))
				expect(botao(raiz, 'Excluir minha conta e dados')).toBeUndefined()
			} finally {
				await desmontar()
			}
		})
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
		// a 20.1 lê a jornada pelo estado civil (task 106, D); sem a chave, é a API de antes e nada aparece
		const semEstadoCivil = {
			obterJornada: async () => ({ estado: 'CONTA_CRIADA', telaAtual: '13-explorar' }),
		}
		const comNegociacao = {
			...semEstadoCivil,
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

		/** C-D8 (task 106, D): o pedido do estado civil no topo da 20.1, só com a chave na jornada e o valor nulo. */
		describe('o pedido do estado civil', () => {
			const jornada = (extra: object = {}) => ({ estado: 'CONTA_CRIADA', telaAtual: '13-explorar', ...extra })
			const CERTIDAO_DE_CASAMENTO = {
				tipo: 'CERTIDAO_ESTADO_CIVIL',
				situacao: 'FALTA',
				documentoId: null,
				enviaPeloApp: true,
			}
			const campo = (raiz: HTMLElement) => raiz.querySelector('select') as HTMLSelectElement | null
			const escolher = (raiz: HTMLElement, valor: string) => {
				const c = campo(raiz) as HTMLSelectElement
				c.value = valor
				c.dispatchEvent(new Event('change', { bubbles: true }))
			}
			const salvar = (raiz: HTMLElement) =>
				[...raiz.querySelectorAll('button')].find(b => b.textContent?.includes('Salvar estado civil'))
			const alerta = (raiz: HTMLElement) => raiz.querySelector('[role="alert"]')?.textContent
			const botaoNa = (raiz: HTMLElement, rotulo: string) =>
				[...raiz.querySelectorAll('button')].find(b => b.textContent?.trim() === rotulo)

			it('sem a chave na jornada (a API de antes): nada aparece', async () => {
				const api = {
					...comNegociacao,
					listarMeusDocumentos: async () => ({ itens: [FALTA] }),
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => raiz.textContent?.includes('Certidão de nascimento'))
					await assentar()
					expect(raiz.textContent).not.toContain('Falta o seu estado civil')
					expect(campo(raiz)).toBeNull()
				} finally {
					await desmontar()
				}
			})

			it('com o estado civil já declarado: nada aparece', async () => {
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: 'CASADO' }),
					listarMeusDocumentos: async () => ({ itens: [FALTA] }),
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => raiz.textContent?.includes('Certidão de nascimento'))
					await assentar()
					expect(raiz.textContent).not.toContain('Falta o seu estado civil')
				} finally {
					await desmontar()
				}
			})

			it('com a chave e o valor nulo: o cartão no topo; salvar relê a lista e a jornada, o cartão some e a certidão do declarado entra', async () => {
				let declarado: string | null = null
				const puts: string[] = []
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: declarado }),
					listarMeusDocumentos: async () => ({ itens: [declarado ? CERTIDAO_DE_CASAMENTO : FALTA] }),
					declararEstadoCivil: async (p: { estadoCivil: string }) => {
						puts.push(p.estadoCivil)
						declarado = p.estadoCivil
						return p
					},
				} as unknown as Api
				const { raiz, queryClient, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => raiz.textContent?.includes('Falta o seu estado civil'))
					expect(raiz.textContent?.indexOf('Falta o seu estado civil')).toBeLessThan(
						raiz.textContent?.indexOf('Certidão de nascimento') ?? 0,
					)
					escolher(raiz, 'CASADO')
					await esperarAte(() => campo(raiz)?.value === 'CASADO')
					// o cartão fica enquanto não salva: a escolha local não o esconde
					expect(raiz.textContent).toContain('Falta o seu estado civil')
					const botao = (await esperarAte(() => salvar(raiz))) as HTMLButtonElement
					botao.focus()
					botao.click()
					await esperarAte(() => !raiz.textContent?.includes('Falta o seu estado civil'))
					expect(puts).toEqual(['CASADO'])
					await esperarAte(() => raiz.textContent?.includes('Certidão de estado civil'))
					// o botão focado saiu da tela: o foco vai ao título, e o sucesso é anunciado
					expect(document.activeElement?.textContent).toBe('Meus documentos')
					expect(raiz.querySelector('[role="status"]')?.textContent).toBe('Estado civil salvo.')
					expect(queryClient.getQueryState(CHAVES.meusDocumentos)?.dataUpdateCount).toBeGreaterThanOrEqual(2)
					expect(queryClient.getQueryState(CHAVES.jornada)?.dataUpdateCount).toBeGreaterThanOrEqual(2)
				} finally {
					await desmontar()
				}
			})

			it('salvar sem escolher diz "Escolha o estado civil." e não manda nada', async () => {
				let puts = 0
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: null }),
					listarMeusDocumentos: async () => ({ itens: [FALTA] }),
					declararEstadoCivil: async () => {
						puts++
					},
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					;(await esperarAte(() => salvar(raiz))).click()
					await esperarAte(() => alerta(raiz))
					expect(alerta(raiz)).toContain('Escolha o estado civil.')
					expect(puts).toBe(0)
				} finally {
					await desmontar()
				}
			})

			it('dois toques em "Salvar" mandam um PUT só, e o campo fica só leitura enquanto vai', async () => {
				let puts = 0
				let solta = () => {}
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: null }),
					listarMeusDocumentos: async () => ({ itens: [FALTA] }),
					declararEstadoCivil: async (p: { estadoCivil: string }) => {
						puts++
						await new Promise<void>(r => {
							solta = r
						})
						return p
					},
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => campo(raiz))
					escolher(raiz, 'SOLTEIRO')
					await esperarAte(() => campo(raiz)?.value === 'SOLTEIRO')
					const botao = (await esperarAte(() => salvar(raiz))) as HTMLButtonElement
					botao.click()
					botao.click()
					await esperarAte(() => campo(raiz)?.getAttribute('aria-disabled') === 'true')
					escolher(raiz, 'VIUVO')
					await assentar()
					expect(campo(raiz)?.value).toBe('SOLTEIRO')
					solta()
					await assentar()
					expect(puts).toBe(1)
				} finally {
					await desmontar()
				}
			})

			it('a falha de rede mostra o erro e devolve o campo editável', async () => {
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: null }),
					listarMeusDocumentos: async () => ({ itens: [FALTA] }),
					declararEstadoCivil: () => Promise.reject(new ErroDeRede()),
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => campo(raiz))
					escolher(raiz, 'CASADO')
					await esperarAte(() => campo(raiz)?.value === 'CASADO')
					;(await esperarAte(() => salvar(raiz))).click()
					await esperarAte(() => alerta(raiz))
					expect(alerta(raiz)).toContain('Sem conexão')
					expect(campo(raiz)?.getAttribute('aria-disabled')).toBeNull()
					expect(raiz.textContent).toContain('Falta o seu estado civil')
				} finally {
					await desmontar()
				}
			})

			it('o 409 (já declarado) relê a jornada e a lista, o cartão some, o foco vai ao título e o texto fica na tela', async () => {
				// o que o servidor tem: a API real só recusa com o estado civil já declarado (e a negociação viva)
				let noServidor: string | null = null
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: noServidor }),
					listarMeusDocumentos: async () => ({ itens: [noServidor ? CERTIDAO_DE_CASAMENTO : FALTA] }),
					declararEstadoCivil: async (p: { estadoCivil: string }) => {
						if (noServidor !== null && noServidor !== p.estadoCivil)
							throw new ErroDaApi(409, 'ESTADO_CIVIL_JA_DECLARADO')
						noServidor = p.estadoCivil
						return p
					},
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => campo(raiz))
					escolher(raiz, 'SOLTEIRO')
					await esperarAte(() => campo(raiz)?.value === 'SOLTEIRO')
					// o corretor declarou entre a leitura e o toque
					noServidor = 'CASADO'
					const botao = (await esperarAte(() => salvar(raiz))) as HTMLButtonElement
					botao.focus()
					botao.click()
					await esperarAte(() => !raiz.textContent?.includes('Falta o seu estado civil'))
					await esperarAte(() => alerta(raiz))
					expect(alerta(raiz)).toContain(
						'O seu estado civil já foi registrado. Se precisar mudar, fale com a DW.',
					)
					// a lista relida pede a certidão do declarado pelo corretor
					await esperarAte(() => raiz.textContent?.includes('Certidão de estado civil'))
					// o botão focado saiu da tela: o foco vai ao título, não ao body
					expect(document.activeElement?.textContent).toBe('Meus documentos')
				} finally {
					await desmontar()
				}
			})

			it('o erro de rede no PUT que gravou: relê a jornada e a lista, e o cartão some sem pedir de novo', async () => {
				let declarado: string | null = null
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: declarado }),
					listarMeusDocumentos: async () => ({ itens: [declarado ? CERTIDAO_DE_CASAMENTO : FALTA] }),
					declararEstadoCivil: async (p: { estadoCivil: string }) => {
						// a resposta se perdeu depois de gravar
						declarado = p.estadoCivil
						throw new ErroDeRede()
					},
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => campo(raiz))
					escolher(raiz, 'CASADO')
					await esperarAte(() => campo(raiz)?.value === 'CASADO')
					;(await esperarAte(() => salvar(raiz))).click()
					await esperarAte(() => !raiz.textContent?.includes('Falta o seu estado civil'))
					await esperarAte(() => raiz.textContent?.includes('Certidão de estado civil'))
					// gravou: nada de "Sem conexão" sobre uma escolha que valeu
					expect(alerta(raiz)).toBeUndefined()
				} finally {
					await desmontar()
				}
			})

			/** Review 2 da D: a lista com dado cujo refetch falha não derruba a tela, e a releitura seguinte a recupera. */
			it('a lista que falha na releitura (sem rede, 500) mantém a 20.1 com o aviso, e o "Tentar de novo" que relê o tira', async () => {
				let derruba = false
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: 'CASADO' }),
					listarMeusDocumentos: async () => {
						if (derruba) throw new ErroDaApi(500, 'ERRO_INTERNO')
						return { itens: [FALTA] }
					},
				} as unknown as Api
				const { raiz, queryClient, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => raiz.textContent?.includes('Certidão de nascimento'))
					derruba = true
					await queryClient
						.fetchQuery({
							queryKey: CHAVES.meusDocumentos,
							queryFn: () => api.listarMeusDocumentos(),
							staleTime: 0,
							retry: false,
						})
						.catch(() => {})
					await esperarAte(() => alerta(raiz)?.includes('Não foi possível ver a situação de agora.'))
					// o dado segue na tela, no lugar do boundary
					expect(raiz.textContent).toContain('Certidão de nascimento')
					// no app (o WebView do Android) não há página para atualizar: quem relê é o botão do aviso (D-18)
					expect(raiz.textContent).not.toContain('Atualize a página')
					derruba = false
					const tentar = (await esperarAte(() => botaoNa(raiz, 'Tentar de novo'))) as HTMLButtonElement
					tentar.focus()
					tentar.click()
					await esperarAte(() => !raiz.textContent?.includes('Não foi possível ver a situação de agora.'))
					expect(raiz.textContent).toContain('Certidão de nascimento')
					// o botão focado saiu com o aviso: o foco vai ao título da 20.1, não ao body
					expect(document.activeElement?.textContent).toBe('Meus documentos')
				} finally {
					await desmontar()
				}
			})

			/**
			 * Review 3 da D: com a lista falhando, o salvar saía antes do anúncio, e o aviso ficava preso num estado local
			 * mesmo depois de a lista voltar.
			 */
			it('o salvar com a lista falhando na releitura não derruba a 20.1, anuncia o salvo, e o aviso sai quando a lista volta', async () => {
				let declarado: string | null = null
				let derruba = false
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: declarado }),
					listarMeusDocumentos: async () => {
						if (derruba) throw new ErroDaApi(500, 'ERRO_INTERNO')
						return { itens: [FALTA] }
					},
					declararEstadoCivil: async (p: { estadoCivil: string }) => {
						declarado = p.estadoCivil
						derruba = true
						return p
					},
				} as unknown as Api
				const { raiz, queryClient, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => campo(raiz))
					escolher(raiz, 'CASADO')
					await esperarAte(() => campo(raiz)?.value === 'CASADO')
					;(await esperarAte(() => salvar(raiz))).click()
					await esperarAte(() => alerta(raiz))
					expect(alerta(raiz)).toContain('Não foi possível ver a situação de agora.')
					expect(raiz.textContent).toContain('Meus documentos')
					expect(raiz.textContent).toContain('Certidão de nascimento')
					// o PUT gravou: o salvo é dito, mesmo com a lista sem voltar
					expect(raiz.querySelector('[role="status"]')?.textContent).toBe('Estado civil salvo.')
					// a lista relida por outro caminho tira o aviso: ele sai do estado da leitura, não de um estado guardado
					derruba = false
					await queryClient.invalidateQueries({ queryKey: CHAVES.meusDocumentos })
					await esperarAte(() => !raiz.textContent?.includes('Não foi possível ver a situação de agora.'))
				} finally {
					await desmontar()
				}
			})

			it('a escrita incerta que a releitura mostra com OUTRO valor não vira "salvo": mostra o texto do 409', async () => {
				let noServidor: string | null = null
				const api = {
					...comNegociacao,
					obterJornada: async () => jornada({ estadoCivil: noServidor }),
					listarMeusDocumentos: async () => ({ itens: [FALTA] }),
					declararEstadoCivil: async () => {
						// o corretor tinha declarado SOLTEIRO, e a resposta se perdeu
						noServidor = 'SOLTEIRO'
						throw new ErroDeRede()
					},
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => campo(raiz))
					escolher(raiz, 'CASADO')
					await esperarAte(() => campo(raiz)?.value === 'CASADO')
					;(await esperarAte(() => salvar(raiz))).click()
					await esperarAte(() => alerta(raiz))
					expect(alerta(raiz)).toContain(
						'O seu estado civil já foi registrado. Se precisar mudar, fale com a DW.',
					)
					expect(raiz.querySelector('[role="status"]')?.textContent).toBe('')
				} finally {
					await desmontar()
				}
			})

			it('a jornada que falha na releitura depois do PUT: anuncia o salvo e diz que não viu a situação de agora, em vez de voltar à escolha em silêncio', async () => {
				let declarado: string | null = null
				let derruba = false
				const api = {
					...comNegociacao,
					obterJornada: async () => {
						if (derruba) throw new ErroDaApi(500, 'ERRO_INTERNO')
						return jornada({ estadoCivil: declarado })
					},
					listarMeusDocumentos: async () => ({ itens: [declarado ? CERTIDAO_DE_CASAMENTO : FALTA] }),
					declararEstadoCivil: async (p: { estadoCivil: string }) => {
						declarado = p.estadoCivil
						derruba = true
						return p
					},
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => campo(raiz))
					escolher(raiz, 'CASADO')
					await esperarAte(() => campo(raiz)?.value === 'CASADO')
					;(await esperarAte(() => salvar(raiz))).click()
					await esperarAte(() => alerta(raiz))
					expect(alerta(raiz)).toContain('Não foi possível ver a situação de agora.')
					expect(raiz.querySelector('[role="status"]')?.textContent).toBe('Estado civil salvo.')
					// a jornada relida pelo botão do aviso tira o cartão e o aviso
					derruba = false
					;(await esperarAte(() => botaoNa(raiz, 'Tentar de novo'))).click()
					await esperarAte(() => !raiz.textContent?.includes('Falta o seu estado civil'))
					expect(raiz.textContent).not.toContain('Não foi possível ver a situação de agora.')
				} finally {
					await desmontar()
				}
			})
		})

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
				...semEstadoCivil,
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

		/** C-C3 (task 119, C): sem negociação a 20.1 é consulta da pré-aprovação, e fica na tela. */
		describe('a consulta da pré-aprovação (sem negociação)', () => {
			const semCompra = {
				...semEstadoCivil,
				obterNegociacao: naoAchou('NEGOCIACAO_NAO_ENCONTRADA'),
				obterInteresse: naoAchou('INTERESSE_NAO_ENCONTRADO'),
			}
			const botaoNa = (raiz: HTMLElement, rotulo: string) =>
				[...raiz.querySelectorAll('button')].find(b => b.textContent?.trim() === rotulo)
			const EM_REVISAO = { tipo: 'RG_CPF', situacao: 'EM_REVISAO', documentoId: 'd1', enviaPeloApp: false }
			const APROVADO = { tipo: 'CONTRACHEQUE', situacao: 'APROVADO', documentoId: 'd2', enviaPeloApp: false }
			const DEVOLVIDO = {
				tipo: 'COMPROVANTE_RESIDENCIA',
				situacao: 'DEVOLVIDO',
				documentoId: 'd3',
				enviaPeloApp: false,
			}

			it('com consulta: fica na tela, com a situação de cada documento, sem envio nem corretor', async () => {
				const api = {
					...semCompra,
					listarMeusDocumentos: async () => ({ itens: [EM_REVISAO, APROVADO], consulta: true }),
				} as unknown as Api
				const { raiz, router, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => raiz.textContent?.includes('Documento de identidade'))
					await assentar()
					expect(router.state.location.pathname).toBe('/minha-compra/documentos')
					expect(raiz.textContent).toContain('Os documentos que você mandou na pré-aprovação.')
					expect(raiz.textContent).toContain('Em revisão')
					expect(raiz.textContent).toContain('Aprovado')
					expect(raiz.querySelector('input[type="file"]')).toBeNull()
					expect(botaoNa(raiz, 'Enviar')).toBeUndefined()
					expect([...raiz.querySelectorAll('a')].some(a => a.textContent?.startsWith('Falar com'))).toBe(
						false,
					)
				} finally {
					await desmontar()
				}
			})

			it('o devolvido com a jornada numa tela de reenvio (05I): "Reenviar" leva ao envio da pré-aprovação', async () => {
				const api = {
					...semCompra,
					obterJornada: async () => ({ estado: 'PENDENTE', telaAtual: '05I-preaprovacao-pendente' }),
					listarMeusDocumentos: async () => ({ itens: [DEVOLVIDO], consulta: true }),
				} as unknown as Api
				const { raiz, router, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					const reenviar = await esperarAte(() => botaoNa(raiz, 'Reenviar'))
					expect(raiz.textContent).toContain('Reenvie pela pré-aprovação.')
					expect([...raiz.querySelectorAll('a')].some(a => a.textContent?.startsWith('Falar com'))).toBe(
						false,
					)
					expect(botaoNa(raiz, 'Enviar de novo')).toBeUndefined()
					reenviar.click()
					await esperarAte(() => router.state.location.pathname === '/pre-aprovacao/documentos')
				} finally {
					await desmontar()
				}
			})

			it('o devolvido com a jornada na identidade (04A): "Reenviar" leva a /identidade', async () => {
				const api = {
					...semCompra,
					obterJornada: async () => ({
						estado: 'PODE_CONTINUAR',
						telaAtual: '04A-identidade-por-que-confirmar',
					}),
					listarMeusDocumentos: async () => ({ itens: [DEVOLVIDO], consulta: true }),
				} as unknown as Api
				const { raiz, router, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					const reenviar = await esperarAte(() => botaoNa(raiz, 'Reenviar'))
					reenviar.click()
					await esperarAte(() => router.state.location.pathname === '/identidade')
				} finally {
					await desmontar()
				}
			})

			/** Revisão da C, P1: fora de uma tela de reenvio, `/` levaria ao explorar ou à conta, onde não há envio. */
			it('o devolvido com a jornada em outro estado (a devolução depois da aprovação): o texto do corretor, sem botão', async () => {
				const api = {
					...semCompra,
					obterJornada: async () => ({ estado: 'CONTA_CRIADA', telaAtual: '13-explorar' }),
					listarMeusDocumentos: async () => ({ itens: [DEVOLVIDO], consulta: true }),
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() =>
						raiz.textContent?.includes('Seu corretor vai combinar com você como mandar de novo.'),
					)
					await assentar()
					expect(botaoNa(raiz, 'Reenviar')).toBeUndefined()
					expect(raiz.textContent).not.toContain('Reenvie pela pré-aprovação.')
				} finally {
					await desmontar()
				}
			})

			it('o devolvido com a jornada ainda carregando ou com erro: o texto do corretor, sem botão', async () => {
				for (const obterJornada of [() => new Promise(() => {}), () => Promise.reject(new ErroDeRede())]) {
					const api = {
						...semCompra,
						obterJornada,
						listarMeusDocumentos: async () => ({ itens: [DEVOLVIDO], consulta: true }),
					} as unknown as Api
					const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
					try {
						await esperarAte(() =>
							raiz.textContent?.includes('Seu corretor vai combinar com você como mandar de novo.'),
						)
						await assentar()
						expect(botaoNa(raiz, 'Reenviar')).toBeUndefined()
					} finally {
						await desmontar()
					}
				}
			})

			it('sem documento a mostrar: "Nenhum documento da pré-aprovação para mostrar."; com negociação, o texto de hoje', async () => {
				const vazia = {
					...semCompra,
					listarMeusDocumentos: async () => ({ itens: [], consulta: true }),
				} as unknown as Api
				const a = await montarEm('/minha-compra/documentos', vazia)
				try {
					await esperarAte(() =>
						a.raiz.textContent?.includes('Nenhum documento da pré-aprovação para mostrar.'),
					)
					expect(a.raiz.textContent).not.toContain('Nada para enviar agora')
					expect(a.raiz.textContent).not.toContain('Você ainda não mandou documentos.')
				} finally {
					await a.desmontar()
				}
				const comCompra = {
					...comNegociacao,
					listarMeusDocumentos: async () => ({ itens: [], consulta: false }),
				} as unknown as Api
				const b = await montarEm('/minha-compra/documentos', comCompra)
				try {
					await esperarAte(() => b.raiz.textContent?.includes('Nada para enviar agora.'))
					expect(b.raiz.textContent).not.toContain('Nenhum documento da pré-aprovação para mostrar.')
				} finally {
					await b.desmontar()
				}
			})

			/** D-14 (opção b): a API nova não dá mais 404; a negociação que acaba de ser cancelada relê a lista como consulta. */
			it('aberta com negociação, a releitura que volta 200 com consulta fica na tela e mostra a consulta', async () => {
				let cancelada = false
				const api = {
					...comNegociacao,
					listarMeusDocumentos: async () =>
						cancelada ? { itens: [EM_REVISAO], consulta: true } : { itens: [FALTA], consulta: false },
				} as unknown as Api
				const { raiz, router, queryClient, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => raiz.textContent?.includes('Certidão de nascimento'))
					expect(botaoNa(raiz, 'Enviar')).toBeDefined()
					cancelada = true
					void queryClient.invalidateQueries({ queryKey: CHAVES.meusDocumentos })
					await esperarAte(() =>
						raiz.textContent?.includes('Os documentos que você mandou na pré-aprovação.'),
					)
					await assentar()
					expect(router.state.location.pathname).toBe('/minha-compra/documentos')
					expect(raiz.textContent).toContain('Documento de identidade')
					expect(botaoNa(raiz, 'Enviar')).toBeUndefined()
				} finally {
					await desmontar()
				}
			})

			it('o pedido do estado civil continua no topo da consulta quando falta', async () => {
				const api = {
					...semCompra,
					obterJornada: async () => ({ estado: 'CONTA_CRIADA', telaAtual: '13-explorar', estadoCivil: null }),
					listarMeusDocumentos: async () => ({ itens: [EM_REVISAO], consulta: true }),
				} as unknown as Api
				const { raiz, router, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => raiz.textContent?.includes('Falta o seu estado civil'))
					expect(raiz.querySelector('select')).not.toBeNull()
					expect(router.state.location.pathname).toBe('/minha-compra/documentos')
				} finally {
					await desmontar()
				}
			})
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
				...semEstadoCivil,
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

		/**
		 * Review 4 da D: o "Enviar" da linha não olhava a lista velha. Com dois contracheques, o 1º enviado e a releitura da
		 * lista no ar ou falhando, a linha 1 ainda dizia "Enviar de novo", e o mesmo arquivo ia para a 2ª vaga
		 * (`planoDoEnvio` na API). Duas linhas do mesmo tipo na 20.1 são as devolvidas (ou as do app em envio): a 1ª leva
		 * só aparece ali com documento (`vagasDoApp`).
		 */
		describe('dois contracheques devolvidos, com a lista velha depois do envio', () => {
			const devolvido = (id: string) => ({
				tipo: 'CONTRACHEQUE',
				situacao: 'DEVOLVIDO',
				documentoId: id,
				enviaPeloApp: true,
			})
			const SEM_SITUACAO = 'Não foi possível ver a situação de agora.'
			const enviarDeNovo = (raiz: HTMLElement) =>
				[...raiz.querySelectorAll('li button')].find(b => b.textContent?.trim() === 'Enviar de novo') as
					| HTMLButtonElement
					| undefined

			it('com a releitura da lista no ar: a linha enviada não manda o arquivo de novo', async () => {
				let leituras = 0
				let iniciados = 0
				const api = {
					...comNegociacao,
					listarMeusDocumentos: () => {
						leituras++
						if (leituras === 1) return Promise.resolve({ itens: [devolvido('d1'), devolvido('d2')] })
						return new Promise(() => {})
					},
					iniciarEnvioDaLeva: async () => {
						iniciados++
						return { documentoId: `n${iniciados}`, uploadUrl: 'data:,', expiresAt: '' }
					},
					confirmarEnvioDaLeva: async () => ({ situacao: 'AGUARDANDO_REVISAO' }),
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api)
				try {
					await esperarAte(() => raiz.querySelectorAll('input[type="file"]').length === 2)
					escolherArquivo(raiz)
					await esperarAte(() => leituras >= 2)
					await assentar()
					enviarDeNovo(raiz)?.click()
					escolherArquivo(raiz)
					await assentar()
					expect(iniciados).toBe(1)
					// no ar não é falha: sem aviso
					expect(raiz.textContent).not.toContain(SEM_SITUACAO)
				} finally {
					await desmontar()
				}
			})

			it('com a releitura da lista falhando: o aviso, a linha sem ação e o arquivo que não vai de novo', async () => {
				let leituras = 0
				let iniciados = 0
				const api = {
					...comNegociacao,
					listarMeusDocumentos: async () => {
						leituras++
						if (leituras === 1) return { itens: [devolvido('d1'), devolvido('d2')] }
						throw new ErroDaApi(500, 'ERRO_INTERNO')
					},
					iniciarEnvioDaLeva: async () => {
						iniciados++
						return { documentoId: `n${iniciados}`, uploadUrl: 'data:,', expiresAt: '' }
					},
					confirmarEnvioDaLeva: async () => ({ situacao: 'AGUARDANDO_REVISAO' }),
				} as unknown as Api
				const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api, comSessao, async qc =>
					qc.setDefaultOptions({ queries: { retry: false } }),
				)
				try {
					await esperarAte(() => raiz.querySelectorAll('input[type="file"]').length === 2)
					escolherArquivo(raiz)
					await esperarAte(() => raiz.querySelector('[role="alert"]')?.textContent?.includes(SEM_SITUACAO))
					expect(enviarDeNovo(raiz)?.getAttribute('aria-disabled')).toBe('true')
					enviarDeNovo(raiz)?.click()
					escolherArquivo(raiz)
					await assentar()
					expect(iniciados).toBe(1)
				} finally {
					await desmontar()
				}
			})
		})

		/**
		 * Review 5 da D (P2-1): sem rede a releitura da lista pausa (`fetchStatus: 'paused'`), sem estar no ar nem em erro. A
		 * linha seguia "Enviar", e o arquivo que chegasse ao campo ficaria na fila da mutation, também pausada, para sair
		 * junto com a rede.
		 */
		it('sem rede, com a releitura da lista pausada: o aviso, a linha sem ação, e o arquivo não vai nem quando a rede volta', async () => {
			const SEM_SITUACAO = 'Não foi possível ver a situação de agora.'
			let iniciados = 0
			const api = {
				...comNegociacao,
				listarMeusDocumentos: async () => ({ itens: [FALTA] }),
				iniciarEnvioDaLeva: async () => {
					iniciados++
					return { documentoId: `n${iniciados}`, uploadUrl: 'data:,', expiresAt: '' }
				},
				confirmarEnvioDaLeva: async () => ({ situacao: 'AGUARDANDO_REVISAO' }),
			} as unknown as Api
			const { raiz, queryClient, desmontar } = await montarEm('/minha-compra/documentos', api)
			try {
				await esperarAte(() => raiz.querySelector('input[type="file"]'))
				await assentar()
				onlineManager.setOnline(false)
				void queryClient.invalidateQueries({ queryKey: CHAVES.meusDocumentos })
				await esperarAte(() => queryClient.getQueryState(CHAVES.meusDocumentos)?.fetchStatus === 'paused')
				await esperarAte(() => raiz.querySelector('[role="alert"]')?.textContent?.includes(SEM_SITUACAO))
				const linha = raiz.querySelector('li button') as HTMLButtonElement
				expect(linha.getAttribute('aria-disabled')).toBe('true')
				linha.click()
				escolherArquivo(raiz)
				await assentar()
				expect(iniciados).toBe(0)
				onlineManager.setOnline(true)
				await esperarAte(() => !raiz.textContent?.includes(SEM_SITUACAO))
				await assentar()
				expect(iniciados).toBe(0)
			} finally {
				await desmontar()
			}
		})

		/**
		 * Review 4 da D: a lista em erro com dado (uma releitura falhou noutra visita) e a API de volta. A 20.1 montava com
		 * o aviso durante a releitura de montagem, que dá certo, e ele sumia um RTT depois.
		 */
		it('montada sobre a lista em erro com dado: a releitura de montagem que dá certo não mostra o aviso', async () => {
			let solta: (() => void) | undefined
			const api = {
				...comNegociacao,
				listarMeusDocumentos: () =>
					new Promise(r => {
						solta = () => r({ itens: [FALTA] })
					}),
			} as unknown as Api
			const vigia = vigiarAlerta('Não foi possível ver a situação de agora.')
			const { raiz, desmontar } = await montarEm('/minha-compra/documentos', api, comSessao, async qc => {
				qc.setQueryData(CHAVES.meusDocumentos, { itens: [FALTA] })
				await qc
					.fetchQuery({
						queryKey: CHAVES.meusDocumentos,
						queryFn: () => Promise.reject(new ErroDeRede()),
						staleTime: 0,
						retry: false,
					})
					.catch(() => {})
			})
			try {
				await esperarAte(() => raiz.textContent?.includes('Certidão de nascimento'))
				await esperarAte(() => solta)
				await assentar()
				solta?.()
				await assentar()
				await assentar()
				expect(vigia.visto()).toBe(false)
			} finally {
				vigia.parar()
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

	/** revisar-pr §6: o cartão do aviso some com o foco dentro; o foco volta ao diálogo, e não cai no `body`. */
	it('a resposta ao aviso de visita tira o cartão e devolve o foco ao diálogo', async () => {
		const respostas: string[] = []
		const push = {
			iniciar: async () => {},
			deveOferecer: async () => true,
			aceitar: async () => void respostas.push('quero'),
			recusar: () => void respostas.push('agora não'),
		} as unknown as Push
		const api = { registrarInteresse: async () => ({ id: 'i1' }) } as unknown as Api
		const queryClient = new QueryClient()
		const router = criarRouterDoApp(
			{
				queryClient,
				sessao: new Sessao(comSessao, async () => ({ token: 't', refreshToken: 'r' })),
				api,
				push,
			},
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
			await esperarAte(() => raiz.textContent?.includes('Quer aviso das suas visitas?'))
			const agoraNao = await esperarAte(() =>
				[...raiz.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Agora não'),
			)
			agoraNao.focus()
			agoraNao.click()
			await esperarAte(() => !raiz.textContent?.includes('Quer aviso das suas visitas?'))
			expect(respostas).toEqual(['agora não'])
			await esperarAte(() => document.activeElement?.getAttribute('role') === 'dialog')
		} finally {
			root.unmount()
			raiz.remove()
			await new Promise(r => setTimeout(r, 50))
		}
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

describe('pré-aprovação e conta (frente 4, PR F2)', () => {
	let desmontar: (() => Promise<void>) | undefined
	afterEach(async () => {
		await desmontar?.()
		desmontar = undefined
	})
	const pendente = (extra: object = {}) => ({
		estado: 'DOCUMENTOS_PENDENTES',
		telaAtual: '05C-documentos-clt',
		tipoRenda: 'FORMAL',
		documentosEnviados: 2,
		documentosExigidos: 2,
		comprovanteEnviado: true,
		devolvidos: [],
		faltamDaRenda: [],
		...extra,
	})
	async function montarCom(
		caminho: string,
		api: Partial<Record<keyof Api, unknown>>,
		antes?: (queryClient: QueryClient) => Promise<void>,
	) {
		const montado = await montar(
			{ vitrine: async () => ({ empreendimentos: [] }), ...api } as unknown as Api,
			caminho,
			{},
			antes,
		)
		desmontar = montado.desmontar
		return montado.router
	}

	it('a guarda leva a 05A depois da identidade, e a 05C quando a renda já foi escolhida', async () => {
		const router = await montarCom('/', {
			obterJornada: async () => ({
				...pendente(),
				estado: 'IDENTIDADE_CONFIRMADA',
				telaAtual: '05A-preaprovacao-introducao',
			}),
		})
		await esperarAte(() => naTela('Falta pouco para a pré-aprovação'))
		expect(router.state.location.pathname).toBe('/pre-aprovacao')
	})

	it('05A → 05B; dois toques numa opção gravam a renda uma vez e levam aos documentos', async () => {
		let pedidos = 0
		let renda = null as string | null
		const ordem: string[] = []
		await montarCom('/pre-aprovacao', {
			obterJornada: async () =>
				renda
					? pendente({
							documentosEnviados: 0,
							comprovanteEnviado: false,
							faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 }],
							estadoCivil: 'CASADO',
						})
					: {
							...pendente(),
							estado: 'IDENTIDADE_CONFIRMADA',
							telaAtual: '05A-preaprovacao-introducao',
							estadoCivil: null,
						},
			declararEstadoCivil: async (p: { estadoCivil: string }) => {
				ordem.push(`PUT ${p.estadoCivil}`)
				return p
			},
			informarRenda: async (p: { tipo: string }) => {
				pedidos++
				ordem.push(`POST ${p.tipo}`)
				await new Promise(r => setTimeout(r, 30))
				renda = p.tipo
				return { estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }
			},
		})
		;(await esperarAte(() => botaoPorNome('Começar a enviar'))).click()
		await escolherEstadoCivil('CASADO')
		const opcao = await esperarAte(() => opcaoDeRenda('Com carteira assinada'))
		opcao.click()
		opcao.click()
		await esperarAte(() => naTela('Seus dois últimos contracheques'))
		expect(pedidos).toBe(1)
		expect(renda).toBe('FORMAL')
		// o estado civil vai primeiro, e a renda só depois dele (D-4)
		expect(ordem).toEqual(['PUT CASADO', 'POST FORMAL'])
	})

	it('a seta da 05C volta à 05B, e a renda trocada leva aos documentos de novo', async () => {
		let renda = 'FORMAL'
		const estadosCivis: string[] = []
		const router = await montarCom('/pre-aprovacao/documentos', {
			obterJornada: async () =>
				renda === 'FORMAL'
					? pendente({
							documentosEnviados: 0,
							comprovanteEnviado: false,
							faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 }],
							estadoCivil: 'SOLTEIRO',
						})
					: pendente({
							tipoRenda: 'INFORMAL',
							documentosExigidos: 0,
							comprovanteEnviado: false,
							estadoCivil: 'SOLTEIRO',
						}),
			declararEstadoCivil: async (p: { estadoCivil: string }) => {
				estadosCivis.push(p.estadoCivil)
				return p
			},
			informarRenda: async (p: { tipo: string }) => {
				renda = p.tipo
				return { estado: 'DOCUMENTOS_PENDENTES', telaAtual: '05C-documentos-clt' }
			},
		})
		await esperarAte(() => naTela('Seus dois últimos contracheques'))
		;(document.querySelector('button[aria-label="Voltar"]') as HTMLButtonElement).click()
		await esperarAte(() => naTela('Como você recebe seu dinheiro?'))
		expect(router.state.location.pathname).toBe('/pre-aprovacao')
		// o declarado vem marcado, e a renda vale sem escolher de novo; sem toque no campo, nenhum PUT (review da D)
		expect((await esperarAte(() => document.querySelector('select'))).value).toBe('SOLTEIRO')
		const sem = await esperarAte(() => opcaoDeRenda('Sem carteira assinada'))
		sem.click()
		await esperarAte(() => naTela('Comprovante de residência'))
		expect(router.state.location.pathname).toBe('/pre-aprovacao/documentos')
		expect(estadosCivis).toEqual([])
	})

	it('a etapa que já mudou (o Hub mexeu) relê a jornada e segue a guarda', async () => {
		let mudou = false
		const router = await montarCom('/pre-aprovacao', {
			obterJornada: async () =>
				mudou
					? { ...pendente(), estado: 'EM_ANALISE', telaAtual: '13-explorar' }
					: {
							...pendente(),
							estado: 'IDENTIDADE_CONFIRMADA',
							telaAtual: '05A-preaprovacao-introducao',
							estadoCivil: null,
						},
			declararEstadoCivil: async (p: { estadoCivil: string }) => p,
			informarRenda: async () => {
				mudou = true
				throw new ErroDaApi(409, 'TRANSICAO_INVALIDA')
			},
		})
		;(await esperarAte(() => botaoPorNome('Começar a enviar'))).click()
		await escolherEstadoCivil('VIUVO')
		;(await esperarAte(() => opcaoDeRenda('Com carteira assinada'))).click()
		await esperarAte(() => router.state.location.pathname === '/explorar')
	})

	/**
	 * O estado civil da 05B (task 106, D-4, D-11, C-D6, C-D7). A API de antes não manda a chave `estadoCivil`: sem
	 * ela, a 05B é a de hoje, e a renda vai direto.
	 */
	describe('05B · estado civil (task 106, D)', () => {
		const daIntro = (extra: object = {}) => ({
			...pendente(),
			estado: 'IDENTIDADE_CONFIRMADA',
			telaAtual: '05A-preaprovacao-introducao',
			...extra,
		})
		const naRenda = async () => {
			;(await esperarAte(() => botaoPorNome('Começar a enviar'))).click()
			await esperarAte(() => opcaoDeRenda('Com carteira assinada'))
		}
		const textoDoAlerta = () => document.querySelector('[role="alert"]')?.textContent

		it('sem a chave na jornada (a API de antes): nenhum campo, e a renda vai sem o PUT', async () => {
			let puts = 0
			const rendas: string[] = []
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro(),
				declararEstadoCivil: async () => {
					puts++
				},
				informarRenda: async (p: { tipo: string }) => {
					rendas.push(p.tipo)
					return { estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }
				},
			})
			await naRenda()
			expect(document.querySelector('select')).toBeNull()
			expect(opcaoDeRenda('Com carteira assinada')?.getAttribute('aria-disabled')).toBeNull()
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => rendas.length === 1)
			expect(puts).toBe(0)
		})

		it('sem estado civil: as opções ficam aria-disabled com o motivo, e o toque não manda nada', async () => {
			let pedidos = 0
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro({ estadoCivil: null }),
				declararEstadoCivil: async () => {
					pedidos++
				},
				informarRenda: async () => {
					pedidos++
				},
			})
			await naRenda()
			expect(naTela('Escolha antes o seu estado civil')).toBe(true)
			expect((document.querySelector('select') as HTMLSelectElement).value).toBe('')
			for (const rotulo of ['Com carteira assinada', 'Sem carteira assinada', 'As duas']) {
				const o = opcaoDeRenda(rotulo) as HTMLButtonElement
				expect(o.getAttribute('aria-disabled')).toBe('true')
				// nunca o `disabled` nativo (revisar-pr §6)
				expect(o.disabled).toBe(false)
				o.click()
			}
			await assentar()
			expect(pedidos).toBe(0)
			// escolhido o estado civil, as três liberam
			await escolherEstadoCivil('CASADO')
			await esperarAte(() => opcaoDeRenda('As duas')?.getAttribute('aria-disabled') === null)
		})

		it('o declarado vem marcado e as opções já valem', async () => {
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro({ estadoCivil: 'DIVORCIADO' }),
			})
			await naRenda()
			expect((document.querySelector('select') as HTMLSelectElement).value).toBe('DIVORCIADO')
			expect(naTela('Escolha antes')).toBe(false)
			expect(opcaoDeRenda('Com carteira assinada')?.getAttribute('aria-disabled')).toBeNull()
		})

		/** Review da D: o estado civil em cache que a pessoa não tocou desfazia a correção do corretor. */
		it('declarado e sem toque no campo: a renda vai sozinha, sem PUT', async () => {
			let puts = 0
			const rendas: string[] = []
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro({ estado: 'TIPO_RENDA_ESCOLHIDO', estadoCivil: 'SOLTEIRO' }),
				declararEstadoCivil: async () => {
					puts++
				},
				informarRenda: async (p: { tipo: string }) => {
					rendas.push(p.tipo)
					return { estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }
				},
			})
			await naRenda()
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => rendas.length === 1)
			expect(puts).toBe(0)
		})

		it('declarado e trocado pela pessoa: o PUT vai com o escolhido, e depois a renda', async () => {
			const pedidos: string[] = []
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro({ estadoCivil: 'SOLTEIRO' }),
				declararEstadoCivil: async (p: { estadoCivil: string }) => {
					pedidos.push(`PUT ${p.estadoCivil}`)
					return p
				},
				informarRenda: async (p: { tipo: string }) => {
					pedidos.push(`POST ${p.tipo}`)
					return { estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }
				},
			})
			await naRenda()
			await escolherEstadoCivil('CASADO')
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => pedidos.length === 2)
			expect(pedidos).toEqual(['PUT CASADO', 'POST FORMAL'])
		})

		it('o PUT que falha mostra o erro e não manda a renda; o 400 diz "Escolha o estado civil."', async () => {
			let rendas = 0
			let falha: unknown = new ErroDeRede()
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro({ estadoCivil: null }),
				declararEstadoCivil: async () => {
					throw falha
				},
				informarRenda: async () => {
					rendas++
				},
			})
			await naRenda()
			await escolherEstadoCivil('CASADO')
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => textoDoAlerta())
			expect(textoDoAlerta()).toContain('Sem conexão')
			falha = new ErroDaApi(400, 'ENTRADA_INVALIDA')
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => textoDoAlerta()?.includes('Escolha o estado civil.'))
			expect(rendas).toBe(0)
			// o campo volta a aceitar a troca
			expect(document.querySelector('select')?.getAttribute('aria-disabled')).toBeNull()
		})

		/** Review 2 da D: o valor tocado já gravado não sobrevive à escrita, ou reenviaria e desfaria a correção do corretor. */
		it('o PUT gravou e a renda falhou: o toque de novo não reenvia o PUT, e a jornada relida manda', async () => {
			const pedidos: string[] = []
			let noServidor: string | null = null
			let derruba = true
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro({ estadoCivil: noServidor }),
				declararEstadoCivil: async (p: { estadoCivil: string }) => {
					pedidos.push(`PUT ${p.estadoCivil}`)
					// o corretor corrigiu para SOLTEIRO logo depois da gravação
					noServidor = 'SOLTEIRO'
					return p
				},
				informarRenda: async (p: { tipo: string }) => {
					pedidos.push(`POST ${p.tipo}`)
					if (derruba) throw new ErroDaApi(500, 'ERRO_INTERNO')
					return { estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }
				},
			})
			await naRenda()
			await escolherEstadoCivil('CASADO')
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => textoDoAlerta())
			await esperarAte(() => (document.querySelector('select') as HTMLSelectElement).value === 'SOLTEIRO')
			derruba = false
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => pedidos.length === 3)
			expect(pedidos).toEqual(['PUT CASADO', 'POST FORMAL', 'POST FORMAL'])
		})

		/**
		 * Review 3 da D: com a releitura da jornada também falhando, o tocado ficava e o toque seguinte reenviava o PUT,
		 * desfazendo a correção do corretor. O valor que o PUT confirmou não vai de novo, releia a jornada ou não.
		 */
		it('o PUT gravou, a jornada não voltou e a renda falhou: o toque de novo não reenvia o PUT', async () => {
			const pedidos: string[] = []
			let noServidor: string | null = null
			let derrubaJornada = false
			let derrubaRenda = true
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => {
					if (derrubaJornada) throw new ErroDaApi(500, 'ERRO_INTERNO')
					return daIntro({ estadoCivil: noServidor })
				},
				declararEstadoCivil: async (p: { estadoCivil: string }) => {
					pedidos.push(`PUT ${p.estadoCivil}`)
					// o corretor corrigiu para SOLTEIRO logo depois, e a releitura da jornada falha
					noServidor = 'SOLTEIRO'
					derrubaJornada = true
					return p
				},
				informarRenda: async (p: { tipo: string }) => {
					pedidos.push(`POST ${p.tipo}`)
					derrubaJornada = false
					if (derrubaRenda) throw new ErroDaApi(500, 'ERRO_INTERNO')
					return { estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }
				},
			})
			await naRenda()
			await escolherEstadoCivil('CASADO')
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => textoDoAlerta())
			derrubaRenda = false
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => pedidos.length >= 3)
			await assentar()
			expect(pedidos).toEqual(['PUT CASADO', 'POST FORMAL', 'POST FORMAL'])
		})

		it('o PUT confirmado e a pessoa que troca e volta ao mesmo valor: a escolha dela vai de novo', async () => {
			const pedidos: string[] = []
			let noServidor: string | null = null
			let derrubaJornada = false
			let derrubaRenda = true
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => {
					if (derrubaJornada) throw new ErroDaApi(500, 'ERRO_INTERNO')
					return daIntro({ estadoCivil: noServidor })
				},
				declararEstadoCivil: async (p: { estadoCivil: string }) => {
					pedidos.push(`PUT ${p.estadoCivil}`)
					noServidor = 'SOLTEIRO'
					derrubaJornada = true
					return p
				},
				informarRenda: async (p: { tipo: string }) => {
					pedidos.push(`POST ${p.tipo}`)
					derrubaJornada = false
					if (derrubaRenda) throw new ErroDaApi(500, 'ERRO_INTERNO')
					return { estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }
				},
			})
			await naRenda()
			await escolherEstadoCivil('CASADO')
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => textoDoAlerta())
			// a pessoa toca de novo no campo: o que ela escolhe agora vale, mesmo que seja o já confirmado
			await escolherEstadoCivil('VIUVO')
			// a troca passa pela mesma trava das ações: a seguinte espera a anterior soltar
			await assentar()
			await escolherEstadoCivil('CASADO')
			await esperarAte(() => (document.querySelector('select') as HTMLSelectElement).value === 'CASADO')
			derrubaRenda = false
			derrubaJornada = false
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => pedidos.length >= 4)
			await assentar()
			expect(pedidos).toEqual(['PUT CASADO', 'POST FORMAL', 'PUT CASADO', 'POST FORMAL'])
		})

		it('o POST da renda que falha: o toque de novo manda só a renda, com o PUT já relido', async () => {
			const pedidos: string[] = []
			let noServidor: string | null = null
			let derruba = true
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro({ estadoCivil: noServidor }),
				declararEstadoCivil: async (p: { estadoCivil: string }) => {
					pedidos.push(`PUT ${p.estadoCivil}`)
					noServidor = p.estadoCivil
					return p
				},
				informarRenda: async (p: { tipo: string }) => {
					pedidos.push(`POST ${p.tipo}`)
					if (derruba) throw new ErroDeRede()
					return { estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }
				},
			})
			await naRenda()
			await escolherEstadoCivil('UNIAO_ESTAVEL')
			opcaoDeRenda('As duas')?.click()
			await esperarAte(() => textoDoAlerta())
			derruba = false
			opcaoDeRenda('As duas')?.click()
			await esperarAte(() => pedidos.length === 3)
			expect(pedidos).toEqual(['PUT UNIAO_ESTAVEL', 'POST FORMAL_E_INFORMAL', 'POST FORMAL_E_INFORMAL'])
		})

		it('o 409 (já declarado) relê a jornada, a escolha volta ao declarado e a renda não vai', async () => {
			let leituras = 0
			let rendas = 0
			// o que o servidor tem: a API real só recusa com o estado civil já declarado (e a negociação viva do cliente)
			let noServidor: string | null = null
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => {
					leituras++
					return daIntro({ estadoCivil: noServidor })
				},
				declararEstadoCivil: async (p: { estadoCivil: string }) => {
					if (noServidor !== null && noServidor !== p.estadoCivil)
						throw new ErroDaApi(409, 'ESTADO_CIVIL_JA_DECLARADO')
					noServidor = p.estadoCivil
					return p
				},
				informarRenda: async () => {
					rendas++
				},
			})
			await naRenda()
			await escolherEstadoCivil('CASADO')
			// o corretor declarou entre a leitura e o toque
			noServidor = 'SOLTEIRO'
			opcaoDeRenda('Com carteira assinada')?.click()
			await esperarAte(() => textoDoAlerta())
			expect(textoDoAlerta()).toContain(
				'O seu estado civil já foi registrado. Se precisar mudar, fale com a DW.',
			)
			await esperarAte(() => (document.querySelector('select') as HTMLSelectElement).value === 'SOLTEIRO')
			expect(leituras).toBeGreaterThanOrEqual(2)
			expect(rendas).toBe(0)
		})

		it('com a renda em voo, trocar o estado civil não passa (a mesma trava), no mesmo tick e depois dele', async () => {
			const puts: string[] = []
			let solta = () => {}
			await montarCom('/pre-aprovacao', {
				obterJornada: async () => daIntro({ estadoCivil: null }),
				declararEstadoCivil: async (p: { estadoCivil: string }) => {
					puts.push(p.estadoCivil)
					await new Promise<void>(r => {
						solta = r
					})
					return p
				},
				informarRenda: async () => ({ estado: 'TIPO_RENDA_ESCOLHIDO', telaAtual: '05C-documentos-clt' }),
			})
			await naRenda()
			await escolherEstadoCivil('CASADO')
			await esperarAte(() => opcaoDeRenda('Com carteira assinada')?.getAttribute('aria-disabled') === null)
			opcaoDeRenda('Com carteira assinada')?.click()
			// no mesmo tick do toque: a trava é síncrona
			await escolherEstadoCivil('VIUVO')
			const campo = document.querySelector('select') as HTMLSelectElement
			expect(campo.value).toBe('CASADO')
			// e já renderizado o envio: só leitura, e a troca continua sem passar
			await esperarAte(() => campo.getAttribute('aria-disabled') === 'true')
			await escolherEstadoCivil('DIVORCIADO')
			expect(campo.value).toBe('CASADO')
			solta()
			await assentar()
			expect(puts).toEqual(['CASADO'])
		})
	})

	it('o extrato que falta (#297) abre a 05D', async () => {
		await montarCom('/pre-aprovacao/documentos', {
			obterJornada: async () =>
				pendente({
					tipoRenda: 'INFORMAL',
					documentosEnviados: 0,
					documentosExigidos: 1,
					comprovanteEnviado: false,
					faltamDaRenda: [{ tipo: 'EXTRATO_BANCARIO', faltam: 1 }],
				}),
		})
		await esperarAte(() => naTela('Seu extrato bancário'))
		expect(naTela('1 de 3 enviados')).toBe(true)
	})

	/**
	 * Review 3 da D: a jornada que não volta depois de um envio ficava com o dado velho na tela, sem aviso, e a vaga já
	 * enviada aceitava o mesmo arquivo de novo (a API confere só o que ainda falta).
	 */
	describe('a releitura da jornada que falha depois de um envio', () => {
		const SEM_SITUACAO = 'Não foi possível ver a situação de agora.'
		/** Escolhe um PDF no `<input type="file">` de índice `i` da tela, como faria o seletor do aparelho. */
		const mandarPdf = (i = 0) => {
			const campo = document.querySelectorAll<HTMLInputElement>('input[type="file"]')[i] as HTMLInputElement
			const pdf = new File([new TextEncoder().encode('%PDF-1.4')], 'doc.pdf', { type: 'application/pdf' })
			Object.defineProperty(campo, 'files', { value: [pdf], configurable: true })
			campo.dispatchEvent(new Event('change', { bubbles: true }))
		}
		const textoDoAlerta = () => document.querySelector('[role="alert"]')?.textContent
		const vaga = (nome: string) =>
			document.querySelector<HTMLButtonElement>(`button[aria-label="Enviar ${nome}"]`) ?? undefined

		it('05C: o aviso com "Tentar de novo" aparece, a vaga não aceita outro envio, e a releitura que volta solta', async () => {
			let enviados = 0
			let iniciados = 0
			let falhas = 0
			let derruba = false
			await montarCom('/pre-aprovacao/documentos', {
				obterJornada: async () => {
					if (derruba) {
						falhas++
						throw new ErroDaApi(500, 'ERRO_INTERNO')
					}
					return pendente({
						documentosEnviados: enviados,
						comprovanteEnviado: false,
						faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 - enviados }],
					})
				},
				iniciarDocumento: async () => {
					iniciados++
					return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
				},
				confirmarDocumento: async () => {
					enviados++
					derruba = true
					return {}
				},
			})
			;(await esperarAte(() => vaga('Contracheque mais recente'))).click()
			mandarPdf()
			await esperarAte(() => falhas >= 1)
			await assentar()
			expect(textoDoAlerta()).toContain(SEM_SITUACAO)
			// o dado velho ainda diz a 1ª vaga como "Enviar": ela deixa de ser botão, e o arquivo que chegue ao campo não vai
			expect(vaga('Contracheque mais recente')).toBeUndefined()
			mandarPdf()
			await assentar()
			expect(iniciados).toBe(1)
			derruba = false
			const tentar = await esperarAte(() => botaoPorNome('Tentar de novo'))
			tentar.focus()
			tentar.click()
			await esperarAte(() => !naTela(SEM_SITUACAO))
			// o botão focado saiu com o aviso: o foco vai ao título, não ao body
			expect(document.activeElement?.textContent).toBe('Seus dois últimos contracheques')
			// relida, a jornada diz a 1ª vaga enviada, e a 2ª aceita o envio
			expect(vaga('Contracheque mais recente')).toBeUndefined()
			vaga('Contracheque anterior')?.click()
			mandarPdf()
			await esperarAte(() => iniciados === 2)
		})

		it('05E: o aviso com "Tentar de novo" aparece, o comprovante não vai de novo, e a releitura que volta segue ao resumo', async () => {
			let enviado = false
			let iniciados = 0
			let falhas = 0
			let derruba = false
			await montarCom('/pre-aprovacao/documentos', {
				obterJornada: async () => {
					if (derruba) {
						falhas++
						throw new ErroDaApi(500, 'ERRO_INTERNO')
					}
					return pendente({ comprovanteEnviado: enviado })
				},
				iniciarDocumento: async () => {
					iniciados++
					return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
				},
				confirmarDocumento: async () => {
					enviado = true
					derruba = true
					return {}
				},
			})
			await esperarAte(() => naTela('Serve qualquer uma destas'))
			// o segundo campo é o do PDF ("Enviar arquivo")
			mandarPdf(1)
			await esperarAte(() => falhas >= 1)
			await assentar()
			expect(textoDoAlerta()).toContain(SEM_SITUACAO)
			// a 05E velha segue na tela: nem a foto nem o arquivo vão de novo
			mandarPdf(1)
			mandarPdf(0)
			await assentar()
			expect(iniciados).toBe(1)
			derruba = false
			const tentar = await esperarAte(() => botaoPorNome('Tentar de novo'))
			tentar.focus()
			tentar.click()
			await esperarAte(() => naTela('Mandar para a análise'))
			expect(naTela(SEM_SITUACAO)).toBe(false)
			// o passo inteiro saiu com o botão focado: a rota leva o foco ao título do passo novo, não ao body (review 4 da D)
			expect(document.activeElement?.tagName).toBe('H1')
			expect(document.activeElement?.textContent).toBe('Tudo pronto')
		})

		/**
		 * Review 4 da D: o bloqueio só valia depois de a releitura falhar. Entre o envio dar certo e a releitura voltar, a
		 * vaga velha ainda dizia "Enviar" e aceitava o mesmo arquivo, que a API punha na outra vaga.
		 */
		it('05C: com a releitura no ar depois do envio, a vaga velha não aceita outro envio, sem aviso nenhum', async () => {
			let enviados = 0
			let iniciados = 0
			let solta: (() => void) | undefined
			const daJornada = () =>
				pendente({
					documentosEnviados: enviados,
					comprovanteEnviado: false,
					faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 - enviados }],
				})
			const vigia = vigiarAlerta(SEM_SITUACAO)
			try {
				await montarCom('/pre-aprovacao/documentos', {
					obterJornada: () => {
						if (enviados === 0) return Promise.resolve(daJornada())
						// a releitura depois do envio fica no ar até o teste soltar
						return new Promise(r => {
							solta = () => r(daJornada())
						})
					},
					iniciarDocumento: async () => {
						iniciados++
						return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
					},
					confirmarDocumento: async () => {
						enviados++
						return {}
					},
				})
				;(await esperarAte(() => vaga('Contracheque mais recente'))).click()
				mandarPdf()
				await esperarAte(() => solta)
				await assentar()
				// o dado velho ainda diz a 1ª vaga como "Enviar": o toque nela e o arquivo que chegue ao campo não vão
				vaga('Contracheque mais recente')?.click()
				mandarPdf()
				await assentar()
				expect(iniciados).toBe(1)
				solta?.()
				await esperarAte(() => !vaga('Contracheque mais recente'))
				// relida, a 2ª vaga aceita o envio
				;(await esperarAte(() => vaga('Contracheque anterior'))).click()
				mandarPdf()
				await esperarAte(() => iniciados === 2)
				// a releitura no ar não é falha: nenhum aviso em momento nenhum
				expect(vigia.visto()).toBe(false)
			} finally {
				vigia.parar()
			}
		})

		/** Review 4 da D: a rota que leva o foco ao título quando o passo troca não o rouba na montagem sem cache. */
		it('05C aberta sem a jornada no cache: o passo que chega não leva o foco ao título', async () => {
			await montarCom('/pre-aprovacao/documentos', {
				obterJornada: async () =>
					pendente({
						documentosEnviados: 0,
						comprovanteEnviado: false,
						faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 }],
					}),
			})
			await esperarAte(() => naTela('Seus dois últimos contracheques'))
			await assentar()
			expect(document.activeElement).toBe(document.body)
		})

		/** Review 4 da D: o aviso que saísse quando o "Tentar de novo" começa a reler levaria o botão de sob o dedo. */
		it('05C: com o "Tentar de novo" relendo, o aviso e o botão ficam, girando, e a vaga segue sem envio', async () => {
			let iniciados = 0
			let derruba = false
			let solta: (() => void) | undefined
			const dado = () =>
				pendente({
					documentosEnviados: 1,
					comprovanteEnviado: false,
					faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 1 }],
				})
			await montarCom('/pre-aprovacao/documentos', {
				obterJornada: () => {
					if (derruba) return Promise.reject(new ErroDaApi(500, 'ERRO_INTERNO'))
					if (solta === undefined && iniciados > 0)
						return new Promise(r => {
							solta = () => r(dado())
						})
					return Promise.resolve(
						pendente({
							documentosEnviados: 0,
							comprovanteEnviado: false,
							faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 }],
						}),
					)
				},
				iniciarDocumento: async () => {
					iniciados++
					return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
				},
				confirmarDocumento: async () => {
					derruba = true
					return {}
				},
			})
			;(await esperarAte(() => vaga('Contracheque mais recente'))).click()
			mandarPdf()
			const tentar = await esperarAte(() => botaoPorNome('Tentar de novo'))
			derruba = false
			tentar.focus()
			tentar.click()
			await esperarAte(() => solta)
			await assentar()
			// relendo: o mesmo botão segue na tela, girando e com o foco, e o aviso não sai
			expect(botaoPorNome('Tentar de novo')).toBe(tentar)
			expect(tentar.getAttribute('aria-busy')).toBe('true')
			expect(document.activeElement).toBe(tentar)
			expect(textoDoAlerta()).toContain(SEM_SITUACAO)
			mandarPdf()
			await assentar()
			expect(iniciados).toBe(1)
			solta?.()
			await esperarAte(() => !naTela(SEM_SITUACAO))
			expect(document.activeElement?.textContent).toBe('Seus dois últimos contracheques')
		})

		it('05E: com a releitura no ar depois do envio, nem a foto nem o arquivo vão de novo, sem aviso nenhum', async () => {
			let enviado = false
			let iniciados = 0
			let solta: (() => void) | undefined
			const vigia = vigiarAlerta(SEM_SITUACAO)
			try {
				await montarCom('/pre-aprovacao/documentos', {
					obterJornada: () => {
						if (!enviado) return Promise.resolve(pendente({ comprovanteEnviado: false }))
						return new Promise(r => {
							solta = () => r(pendente({ comprovanteEnviado: true }))
						})
					},
					iniciarDocumento: async () => {
						iniciados++
						return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
					},
					confirmarDocumento: async () => {
						enviado = true
						return {}
					},
				})
				await esperarAte(() => naTela('Serve qualquer uma destas'))
				mandarPdf(1)
				await esperarAte(() => solta)
				await assentar()
				mandarPdf(1)
				mandarPdf(0)
				await assentar()
				expect(iniciados).toBe(1)
				solta?.()
				await esperarAte(() => naTela('Mandar para a análise'))
				expect(vigia.visto()).toBe(false)
			} finally {
				vigia.parar()
			}
		})

		/**
		 * Review 4 da D: a jornada em erro com dado (uma releitura falhou noutra rota; a chave é a mesma) e a API de volta.
		 * A 05C montava com o aviso durante a releitura de montagem, que dá certo, e ele sumia um RTT depois.
		 */
		it('05C montada sobre a jornada em erro com dado: a releitura de montagem que dá certo não mostra o aviso', async () => {
			let iniciados = 0
			let solta: (() => void) | undefined
			const dado = pendente({
				documentosEnviados: 0,
				comprovanteEnviado: false,
				faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 }],
			})
			const vigia = vigiarAlerta(SEM_SITUACAO)
			try {
				await montarCom(
					'/pre-aprovacao/documentos',
					{
						obterJornada: () =>
							new Promise(r => {
								solta = () => r(dado)
							}),
						iniciarDocumento: async () => {
							iniciados++
							return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
						},
					},
					async queryClient => {
						queryClient.setQueryData(CHAVES.jornada, dado)
						await queryClient
							.fetchQuery({
								queryKey: CHAVES.jornada,
								queryFn: () => Promise.reject(new ErroDeRede()),
								staleTime: 0,
								retry: false,
							})
							.catch(() => {})
					},
				)
				await esperarAte(() => naTela('Seus dois últimos contracheques'))
				await esperarAte(() => solta)
				await assentar()
				// a releitura de montagem no ar também trava a escrita: a vaga pode já ter chegado
				vaga('Contracheque mais recente')?.click()
				mandarPdf()
				await assentar()
				expect(iniciados).toBe(0)
				solta?.()
				await assentar()
				await assentar()
				expect(vigia.visto()).toBe(false)
				// relida, a vaga aceita o envio
				;(await esperarAte(() => vaga('Contracheque mais recente'))).click()
				mandarPdf()
				await esperarAte(() => iniciados === 1)
			} finally {
				vigia.parar()
			}
		})

		/**
		 * Review 5 da D (P2-1): sem rede o TanStack PAUSA a releitura (`fetchStatus: 'paused'`: nem no ar, nem em erro), e a
		 * mutation do envio também pausaria. Com a rede de volta as duas retomariam juntas, o mesmo arquivo duas vezes.
		 */
		describe('sem rede, com a releitura da jornada pausada', () => {
			const dado = () =>
				pendente({
					documentosEnviados: 1,
					comprovanteEnviado: false,
					faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 1 }],
				})
			const pausada = (queryClient: QueryClient) =>
				queryClient.getQueryState(CHAVES.jornada)?.fetchStatus === 'paused'

			it('05C: o aviso, a vaga sem ação, e o toque e o arquivo que chegam ao campo não vão, nem quando a rede volta', async () => {
				let iniciados = 0
				let cliente: QueryClient | undefined
				await montarCom(
					'/pre-aprovacao/documentos',
					{
						obterJornada: async () => dado(),
						iniciarDocumento: async () => {
							iniciados++
							return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
						},
						confirmarDocumento: async () => ({}),
					},
					async queryClient => {
						cliente = queryClient
					},
				)
				const queryClient = cliente as QueryClient
				await esperarAte(() => vaga('Contracheque anterior'))
				onlineManager.setOnline(false)
				void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
				await esperarAte(() => pausada(queryClient))
				await esperarAte(() => textoDoAlerta()?.includes(SEM_SITUACAO))
				// a releitura pausada não é falha nem está no ar: o aviso vem da pausa, e a vaga velha deixa de ser botão
				expect(vaga('Contracheque anterior')).toBeUndefined()
				mandarPdf()
				await assentar()
				expect(iniciados).toBe(0)
				onlineManager.setOnline(true)
				await esperarAte(() => !naTela(SEM_SITUACAO))
				await assentar()
				// o arquivo que chegou sem rede não ficou na fila: a rede de volta não o manda
				expect(iniciados).toBe(0)
			})

			it('05E: o aviso, e nem a foto nem o arquivo vão sem rede, nem quando ela volta', async () => {
				let iniciados = 0
				let cliente: QueryClient | undefined
				await montarCom(
					'/pre-aprovacao/documentos',
					{
						obterJornada: async () => pendente({ comprovanteEnviado: false }),
						iniciarDocumento: async () => {
							iniciados++
							return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
						},
						confirmarDocumento: async () => ({}),
					},
					async queryClient => {
						cliente = queryClient
					},
				)
				const queryClient = cliente as QueryClient
				await esperarAte(() => naTela('Serve qualquer uma destas'))
				onlineManager.setOnline(false)
				void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
				await esperarAte(() => pausada(queryClient))
				await esperarAte(() => textoDoAlerta()?.includes(SEM_SITUACAO))
				mandarPdf(1)
				mandarPdf(0)
				await assentar()
				expect(iniciados).toBe(0)
				onlineManager.setOnline(true)
				await esperarAte(() => !naTela(SEM_SITUACAO))
				await assentar()
				expect(iniciados).toBe(0)
			})

			it('05C: "Tentar de novo" sem rede segue pausado com o aviso; com a rede de volta o aviso sai e a vaga aceita o envio', async () => {
				let iniciados = 0
				let cliente: QueryClient | undefined
				await montarCom(
					'/pre-aprovacao/documentos',
					{
						obterJornada: async () => dado(),
						iniciarDocumento: async () => {
							iniciados++
							return { documentoId: `d${iniciados}`, uploadUrl: 'data:,' }
						},
						confirmarDocumento: async () => ({}),
					},
					async queryClient => {
						cliente = queryClient
					},
				)
				const queryClient = cliente as QueryClient
				await esperarAte(() => vaga('Contracheque anterior'))
				onlineManager.setOnline(false)
				void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
				await esperarAte(() => pausada(queryClient))
				const tentar = await esperarAte(() => botaoPorNome('Tentar de novo'))
				tentar.click()
				await assentar()
				// o pedido do botão também espera a rede: o aviso fica, e a vaga segue sem envio
				expect(naTela(SEM_SITUACAO)).toBe(true)
				mandarPdf()
				await assentar()
				expect(iniciados).toBe(0)
				onlineManager.setOnline(true)
				// o `.finally` do botão derruba o "tentando de novo": o aviso some e o estado assenta em livre
				await esperarAte(() => !naTela(SEM_SITUACAO))
				;(await esperarAte(() => vaga('Contracheque anterior'))).click()
				mandarPdf()
				await esperarAte(() => iniciados === 1)
			})

			/**
			 * A pausa não é erro: com a rede de volta a releitura passa a "no ar" sem `erro`, e o aviso não pode sair do DOM
			 * com o botão focado para voltar (anunciado de novo) se a API falhar nela.
			 */
			it('05C: o "Tentar de novo" que a rede de volta põe a reler mantém o aviso, também quando a releitura falha', async () => {
				let falhas = 0
				let derruba = false
				let cliente: QueryClient | undefined
				await montarCom(
					'/pre-aprovacao/documentos',
					{
						obterJornada: async () => {
							if (derruba) {
								// a falha vem depois de um RTT: a releitura "no ar" chega a ser desenhada antes dela
								await new Promise(r => setTimeout(r, 60))
								falhas++
								throw new ErroDaApi(500, 'ERRO_INTERNO')
							}
							return dado()
						},
					},
					async queryClient => {
						cliente = queryClient
					},
				)
				const queryClient = cliente as QueryClient
				await esperarAte(() => vaga('Contracheque anterior'))
				onlineManager.setOnline(false)
				void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
				await esperarAte(() => pausada(queryClient))
				await esperarAte(() => textoDoAlerta()?.includes(SEM_SITUACAO))
				const tentar = await esperarAte(() => botaoPorNome('Tentar de novo'))
				tentar.focus()
				tentar.click()
				await assentar()
				// de agora até a falha, o aviso não sai do DOM nem por um instante
				let saiu = false
				const olhar = () => {
					if (
						![...document.querySelectorAll('[role="alert"]')].some(a => a.textContent?.includes(SEM_SITUACAO))
					)
						saiu = true
				}
				const observador = new MutationObserver(olhar)
				observador.observe(document.body, { childList: true, subtree: true, characterData: true })
				try {
					derruba = true
					onlineManager.setOnline(true)
					await esperarAte(() => falhas >= 1)
					await assentar()
					await assentar()
					olhar()
					expect(saiu).toBe(false)
					expect(textoDoAlerta()).toContain(SEM_SITUACAO)
				} finally {
					observador.disconnect()
				}
			})
		})
	})

	it('dois toques no "Mandar para a análise" mandam um pedido só, e a 05G aparece', async () => {
		let pedidos = 0
		await montarCom('/pre-aprovacao/documentos', {
			obterJornada: async () => pendente(),
			enviarParaAnalise: async () => {
				pedidos++
				await new Promise(r => setTimeout(r, 30))
				return { estado: 'EM_ANALISE', telaAtual: '13-explorar' }
			},
		})
		const botao = await esperarAte(() => botaoPorNome('Mandar para a análise'))
		botao.click()
		botao.click()
		await esperarAte(() => naTela('Estamos analisando seus documentos com segurança'))
		expect(pedidos).toBe(1)
	})

	it('com devolvido, a 05I vem primeiro, com o motivo; "Reenviar" leva ao envio do contracheque', async () => {
		await montarCom('/pre-aprovacao/documentos', {
			obterJornada: async () =>
				pendente({
					estado: 'PENDENTE',
					telaAtual: '05I-preaprovacao-pendente',
					documentosEnviados: 1,
					devolvidos: [{ tipo: 'CONTRACHEQUE', motivo: 'A foto ficou cortada' }],
					faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 1 }],
				}),
		})
		await esperarAte(() => naTela('Um documento precisa ser reenviado'))
		expect(naTela('A foto ficou cortada')).toBe(true)
		;(await esperarAte(() => botaoPorNome('Reenviar'))).click()
		await esperarAte(() => naTela('Seus dois últimos contracheques'))
	})

	it('a faixa "Continue sua pré-aprovação" leva ao passo atual que a jornada diz', async () => {
		const router = await montarCom('/explorar', {
			obterJornada: async () =>
				pendente({
					documentosEnviados: 0,
					comprovanteEnviado: false,
					faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 }],
				}),
		})
		await abrirFaixa()
		;(await esperarAte(() => botaoPorNome('Continuar pré-aprovação'))).click()
		await esperarAte(() => naTela('Seus dois últimos contracheques'))
		expect(router.state.location.pathname).toBe('/pre-aprovacao/documentos')
	})

	it('a faixa da recusada leva à 05J', async () => {
		await montarCom('/explorar', {
			obterJornada: async () => ({ ...pendente(), estado: 'RECUSADA', telaAtual: '13-explorar' }),
		})
		await abrirFaixa()
		;(await esperarAte(() => botaoPorNome('Ver detalhes'))).click()
		await esperarAte(() => naTela('Isso não é o fim'))
	})

	it('05H: "Ver apartamentos" cria a conta sem corpo, num pedido só, e vai ao explorar (task 119, D-3)', async () => {
		const pedidos: unknown[][] = []
		let criada = false
		const router = await montarCom('/conta', {
			obterJornada: async () =>
				criada
					? { ...pendente(), estado: 'CONTA_CRIADA', telaAtual: '13-explorar' }
					: { ...pendente(), estado: 'CONTA_LIBERADA', telaAtual: '05K-conta-liberada' },
			criarConta: async (...args: unknown[]) => {
				pedidos.push(args)
				await new Promise(r => setTimeout(r, 30))
				criada = true
				return { estado: 'CONTA_CRIADA', telaAtual: '13-explorar' }
			},
		})
		await esperarAte(() => naTela('Agora é só escolher o seu apartamento.'))
		expect(naTela('Criar meu acesso')).toBe(false)
		const ver = await esperarAte(() => botaoPorNome('Ver apartamentos'))
		ver.click()
		ver.click()
		await esperarAte(() => botaoPorNome('Ver apartamentos')?.getAttribute('aria-busy') === 'true', 1_000)
		await esperarAte(() => router.state.location.pathname === '/explorar')
		expect(pedidos).toEqual([[]])
	})

	// o 409 que diz "esta tela não é a sua" não vira texto: relê a jornada, e a guarda leva à tela do contato
	it('05H: sem nome ou WhatsApp no cadastro (CONTATO_NAO_INFORMADO), relê a jornada e a guarda leva a /contato', async () => {
		let chamadas = 0
		let semContato = false
		const router = await montarCom('/conta', {
			obterJornada: async () =>
				semContato
					? { ...pendente(), estado: 'CONTA_LIBERADA', telaAtual: '05K-dados-de-contato' }
					: { ...pendente(), estado: 'CONTA_LIBERADA', telaAtual: '05K-conta-liberada' },
			obterMeusDados: async () => ({ nome: null, telefone: null }),
			criarConta: async () => {
				chamadas++
				semContato = true
				throw new ErroDaApi(409, 'CONTATO_NAO_INFORMADO')
			},
		})
		;(await esperarAte(() => botaoPorNome('Ver apartamentos'))).click()
		await esperarAte(() => router.state.location.pathname === '/contato')
		await esperarAte(() => naTela('Seus dados de contato'))
		expect(chamadas).toBe(1)
		expect(naTela('Complete o seu nome e o seu WhatsApp para continuar.')).toBe(false)
	})
})

describe('os dados de contato (task 119, 119.5)', () => {
	let desmontar: (() => Promise<void>) | undefined
	afterEach(async () => {
		await desmontar?.()
		desmontar = undefined
	})
	const semContato = (estado = 'EM_ANALISE') => ({
		estado,
		telaAtual: '05K-dados-de-contato',
		tipoRenda: 'FORMAL',
		documentosEnviados: 2,
		documentosExigidos: 2,
		comprovanteEnviado: true,
		devolvidos: [],
		faltamDaRenda: [],
	})
	const dados = (extra: object = {}) => ({
		nome: null,
		cpfMascarado: '***.982.247-**',
		email: null,
		telefone: null,
		renda: null,
		...extra,
	})
	async function montarCom(
		caminho: string,
		api: Partial<Record<keyof Api, unknown>>,
		extra: Partial<Contexto> = {},
	) {
		const montado = await montar(
			{ vitrine: async () => ({ empreendimentos: [] }), ...api } as unknown as Api,
			caminho,
			extra,
		)
		desmontar = montado.desmontar
		return montado.router
	}
	const campos = () =>
		esperarAte(() => {
			const lista = [...document.querySelectorAll('input')] as HTMLInputElement[]
			return lista.length === 2 ? (lista as [HTMLInputElement, HTMLInputElement]) : null
		})
	const digitar = (campo: HTMLInputElement, valor: string) => {
		const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
		setter?.call(campo, valor)
		campo.dispatchEvent(new Event('input', { bubbles: true }))
	}

	it('a guarda leva à tela do contato quando a jornada diz DADOS_DE_CONTATO, até para quem já está em análise', async () => {
		const router = await montarCom('/', {
			obterJornada: async () => semContato('EM_ANALISE'),
			obterMeusDados: async () => dados(),
		})
		await esperarAte(() => naTela('Seus dados de contato'))
		expect(router.state.location.pathname).toBe('/contato')
		expect(naTela('Confira o seu nome e o seu WhatsApp. O e-mail você já confirmou.')).toBe(true)
		expect(botaoPorNome('Continuar')).toBeDefined()
		expect(botaoPorNome('Sair')).toBeDefined()
	})

	it('a faixa do explorar diz "Complete seus dados" e leva à tela do contato', async () => {
		const router = await montarCom('/explorar', {
			obterJornada: async () => semContato('CONTA_CRIADA'),
			obterMeusDados: async () => dados(),
		})
		await abrirFaixa()
		await esperarAte(() => naTela('Complete seus dados'))
		;(await esperarAte(() => botaoPorNome('Completar dados'))).click()
		await esperarAte(() => naTela('Seus dados de contato'))
		expect(router.state.location.pathname).toBe('/contato')
	})

	it('vem preenchida pelo cadastro, o telefone na máscara; o envio sai com os dígitos, num pedido só, e vai à tela da jornada', async () => {
		const pedidos: unknown[] = []
		let informado = false
		const router = await montarCom('/contato', {
			obterJornada: async () =>
				informado ? { estado: 'EM_ANALISE', telaAtual: '13-explorar' } : semContato(),
			obterMeusDados: async () => dados({ nome: 'Maria', telefone: '83998761234' }),
			informarContatoDaJornada: async (p: unknown) => {
				pedidos.push(p)
				await new Promise(r => setTimeout(r, 30))
				informado = true
				return { estado: 'EM_ANALISE', telaAtual: '13-explorar' }
			},
		})
		const [nome, whatsapp] = await campos()
		await esperarAte(() => nome.value === 'Maria' && whatsapp.value === '(83) 9 9876-1234')
		// os dois campos vêm do cadastro e estão travados: o que se digita não muda o que se vê nem o que sai
		digitar(nome, 'Maria da Silva')
		const continuar = await esperarAte(() => botaoPorNome('Continuar'))
		continuar.click()
		continuar.click()
		// com o pedido em voo, o que se vê é o que foi enviado (revisar-pr §3)
		await esperarAte(() => nome.readOnly && whatsapp.readOnly, 1_000)
		expect(continuar.getAttribute('aria-busy')).toBe('true')
		await esperarAte(() => router.state.location.pathname === '/explorar')
		expect(nome.value).toBe('Maria')
		expect(pedidos).toEqual([{ nome: 'Maria', whatsapp: '83998761234' }])
	})

	it('o GET /cliente que falha abre a tela vazia, e o que a pessoa digita basta para enviar', async () => {
		const pedidos: unknown[] = []
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: async () => {
				throw new ErroDeRede()
			},
			informarContatoDaJornada: async (p: unknown) => {
				pedidos.push(p)
				return { estado: 'EM_ANALISE', telaAtual: '05K-dados-de-contato' }
			},
		})
		const [nome, whatsapp] = await campos()
		expect([nome.value, whatsapp.value]).toEqual(['', ''])
		const continuar = await esperarAte(() => botaoPorNome('Continuar'))
		continuar.click()
		// vazio: o botão está bloqueado e nada sai
		await new Promise(r => setTimeout(r, 50))
		expect(pedidos).toEqual([])
		digitar(nome, 'Joana')
		digitar(whatsapp, '8332225555')
		await esperarAte(() => whatsapp.value === '(83) 3222-5555')
		botaoPorNome('Continuar')?.click()
		await esperarAte(() => pedidos.length === 1)
		expect(pedidos).toEqual([{ nome: 'Joana', whatsapp: '8332225555' }])
	})

	it('o nome que o cadastro já tem vale mais que o rascunho digitado antes de o GET /cliente responder', async () => {
		const pedidos: unknown[] = []
		let chegou: (v: unknown) => void = () => {}
		const resposta = new Promise(r => {
			chegou = r
		})
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: () => resposta,
			informarContatoDaJornada: async (p: unknown) => {
				pedidos.push(p)
				return { estado: 'EM_ANALISE', telaAtual: '05K-dados-de-contato' }
			},
		})
		const [nome, whatsapp] = await campos()
		digitar(nome, 'M')
		await esperarAte(() => nome.value === 'M')
		chegou(dados({ nome: 'Maria', telefone: null }))
		await esperarAte(() => nome.readOnly && nome.value === 'Maria')
		digitar(whatsapp, '83998761234')
		await esperarAte(() => whatsapp.value === '(83) 9 9876-1234')
		botaoPorNome('Continuar')?.click()
		await esperarAte(() => pedidos.length === 1)
		expect(pedidos).toEqual([{ nome: 'Maria', whatsapp: '83998761234' }])
	})

	it('o telefone que o cadastro já tem vale mais que o rascunho digitado antes de o GET /cliente responder', async () => {
		const pedidos: unknown[] = []
		let chegou: (v: unknown) => void = () => {}
		const resposta = new Promise(r => {
			chegou = r
		})
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: () => resposta,
			informarContatoDaJornada: async (p: unknown) => {
				pedidos.push(p)
				return { estado: 'EM_ANALISE', telaAtual: '05K-dados-de-contato' }
			},
		})
		const [nome, whatsapp] = await campos()
		digitar(whatsapp, '839')
		await esperarAte(() => whatsapp.value.replace(/\D/g, '') === '839')
		chegou(dados({ nome: null, telefone: '83998761234' }))
		await esperarAte(() => whatsapp.readOnly && whatsapp.value === '(83) 9 9876-1234')
		digitar(nome, 'Joana')
		await esperarAte(() => nome.value === 'Joana')
		botaoPorNome('Continuar')?.click()
		await esperarAte(() => pedidos.length === 1)
		expect(pedidos).toEqual([{ nome: 'Joana', whatsapp: '83998761234' }])
	})

	it('o nome de um caractere ou o WhatsApp curto não saem (a régua do Zod)', async () => {
		const pedidos: unknown[] = []
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: async () => dados(),
			informarContatoDaJornada: async (p: unknown) => {
				pedidos.push(p)
				return { estado: 'EM_ANALISE', telaAtual: '05K-dados-de-contato' }
			},
		})
		const [nome, whatsapp] = await campos()
		digitar(nome, 'M')
		digitar(whatsapp, '839987612')
		await esperarAte(() => whatsapp.value === '(83) 9987-612')
		botaoPorNome('Continuar')?.click()
		digitar(nome, 'Ma')
		await esperarAte(() => nome.value === 'Ma')
		botaoPorNome('Continuar')?.click()
		await new Promise(r => setTimeout(r, 50))
		expect(pedidos).toEqual([])
	})

	it('a recusa de formato (400) mostra o texto e libera os campos; a rede que cai também, e repetir manda de novo', async () => {
		let chamadas = 0
		const falhas: unknown[] = [new ErroDaApi(400, 'ENTRADA_INVALIDA'), new ErroDeRede()]
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: async () => dados(),
			informarContatoDaJornada: async () => {
				chamadas++
				const falha = falhas.shift()
				if (falha) throw falha
				return { estado: 'EM_ANALISE', telaAtual: '05K-dados-de-contato' }
			},
		})
		const [nome, whatsapp] = await campos()
		digitar(nome, 'Maria')
		digitar(whatsapp, '83998761234')
		await esperarAte(() => nome.value === 'Maria' && whatsapp.value === '(83) 9 9876-1234')
		;(await esperarAte(() => botaoPorNome('Continuar'))).click()
		await esperarAte(() => naTela('Confira os dados e tente de novo.'))
		expect(nome.readOnly || whatsapp.readOnly).toBe(false)
		digitar(nome, 'Maria S')
		await esperarAte(() => !naTela('Confira os dados e tente de novo.'))
		botaoPorNome('Continuar')?.click()
		await esperarAte(() => naTela('Sem conexão. Confira a internet e tente de novo.'))
		botaoPorNome('Continuar')?.click()
		await esperarAte(() => chamadas === 3)
	})

	// a API só preenche o que falta e ignora o campo presente: o que o cadastro já tem não se edita aqui
	it('o campo que o cadastro já tem fica readOnly, com o aviso; o que falta segue editável, e o envio só precisa dele', async () => {
		const pedidos: unknown[] = []
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: async () => dados({ nome: 'Maria da Silva', telefone: null }),
			informarContatoDaJornada: async (p: unknown) => {
				pedidos.push(p)
				return { estado: 'EM_ANALISE', telaAtual: '05K-dados-de-contato' }
			},
		})
		const [nome, whatsapp] = await campos()
		await esperarAte(() => nome.value === 'Maria da Silva')
		expect(nome.readOnly).toBe(true)
		expect(whatsapp.readOnly).toBe(false)
		expect(document.body.textContent?.split('Para mudar, fale com a DW.').length).toBe(2)
		digitar(whatsapp, '83998761234')
		await esperarAte(() => whatsapp.value === '(83) 9 9876-1234')
		botaoPorNome('Continuar')?.click()
		await esperarAte(() => pedidos.length === 1)
		expect(pedidos).toEqual([{ nome: 'Maria da Silva', whatsapp: '83998761234' }])
	})

	it('com o GET /cliente que falha, os dois campos seguem editáveis e sem o aviso', async () => {
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: async () => {
				throw new ErroDeRede()
			},
		})
		const [nome, whatsapp] = await campos()
		expect([nome.readOnly, whatsapp.readOnly]).toEqual([false, false])
		expect(naTela('Para mudar, fale com a DW.')).toBe(false)
	})

	it('quem já tem nome e WhatsApp não fica em /contato: a guarda leva à tela que a jornada diz', async () => {
		const router = await montarCom('/contato', {
			obterJornada: async () => ({ estado: 'CONTA_CRIADA', telaAtual: '13-explorar' }),
			obterMeusDados: async () => dados({ nome: 'Maria', telefone: '83998761234' }),
		})
		await esperarAte(() => router.state.location.pathname === '/explorar')
		expect(naTela('Seus dados de contato')).toBe(false)
	})

	it('com o "Sair" em andamento, o "Continuar" não manda o POST (e fica aria-disabled, nunca disabled)', async () => {
		const pedidos: unknown[] = []
		let soltar = () => {}
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: async () => dados({ nome: 'Maria', telefone: '83998761234' }),
			informarContatoDaJornada: async (p: unknown) => {
				pedidos.push(p)
				return { estado: 'EM_ANALISE', telaAtual: '05K-dados-de-contato' }
			},
			encerrarSessao: () => new Promise<unknown>(r => (soltar = () => r({ encerrada: true }))),
		})
		const [nome] = await campos()
		await esperarAte(() => nome.value === 'Maria')
		;(await esperarAte(() => botaoPorNome('Sair'))).click()
		await esperarAte(() => botaoPorNome('Sair')?.getAttribute('aria-busy') === 'true')
		const continuar = botaoPorNome('Continuar') as HTMLButtonElement
		expect(continuar.getAttribute('aria-disabled')).toBe('true')
		expect(continuar.disabled).toBe(false)
		continuar.click()
		await new Promise(r => setTimeout(r, 50))
		expect(pedidos).toEqual([])
		// solta o encerramento pendente, para o teste não deixar a promessa no ar
		soltar()
		await esperarAte(() => botaoPorNome('Sair')?.getAttribute('aria-busy') !== 'true')
	})

	it('com o "Continuar" em andamento, o "Sair" não encerra a sessão', async () => {
		let encerrou = 0
		let soltar = () => {}
		await montarCom('/contato', {
			obterJornada: async () => semContato(),
			obterMeusDados: async () => dados({ nome: 'Maria', telefone: '83998761234' }),
			informarContatoDaJornada: () =>
				new Promise<unknown>(
					r => (soltar = () => r({ estado: 'EM_ANALISE', telaAtual: '05K-dados-de-contato' })),
				),
			encerrarSessao: async () => {
				encerrou++
				return { encerrada: true }
			},
		})
		const [nome] = await campos()
		await esperarAte(() => nome.value === 'Maria')
		;(await esperarAte(() => botaoPorNome('Continuar'))).click()
		await esperarAte(() => botaoPorNome('Continuar')?.getAttribute('aria-busy') === 'true')
		const sairBotao = botaoPorNome('Sair') as HTMLButtonElement
		expect(sairBotao.getAttribute('aria-disabled')).toBe('true')
		expect(sairBotao.disabled).toBe(false)
		sairBotao.click()
		await new Promise(r => setTimeout(r, 50))
		expect(encerrou).toBe(0)
		soltar()
	})

	it('"Sair" encerra a sessão com o refresh do cofre e volta à abertura', async () => {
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
		const router = await montarCom(
			'/contato',
			{
				obterJornada: async () => semContato(),
				obterMeusDados: async () => dados(),
				encerrarSessao: async (r: string) => {
					encerrados.push(r)
					return { encerrada: true }
				},
			},
			{ sessao: new Sessao(cofre, async () => ({ token: 't', refreshToken: 'r' })) },
		)
		;(await esperarAte(() => botaoPorNome('Sair'))).click()
		await esperarAte(() => router.state.location.pathname === '/abertura')
		expect(encerrados).toEqual(['r-do-cofre'])
		expect(guardado).toBeNull()
	})
})

describe('o sino do Explorar (task 112)', () => {
	const nunca = () => new Promise(() => {})
	const visitaAmanha = { titulo: 'Sua visita é amanhã', corpo: 'Amanhã, 23/10 às 10h.', chegouEm: Date.now() }

	async function montarOExplorar(caixa: CaixaDeAvisos) {
		const api = {
			obterJornada: async () => ({ estado: 'CONTA_CRIADA', telaAtual: '13-explorar' }),
			vitrine: async () => ({ empreendimentos: [] }),
			obterMeusDados: async () => ({ nome: null }),
			obterNegociacao: nunca,
			obterInteresse: nunca,
			obterFinanciamento: nunca,
		} as unknown as Api
		const queryClient = new QueryClient()
		const router = criarRouterDoApp(
			{
				queryClient,
				sessao: new Sessao(comSessao, async () => ({ token: 't', refreshToken: 'r' })),
				api,
				avisos: caixa,
			},
			{ history: createMemoryHistory({ initialEntries: ['/explorar'] }) },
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
		const sino = () => raiz.querySelector<HTMLButtonElement>('button[aria-controls="painel-de-notificacoes"]')
		await esperarAte(sino)
		const desmontar = async () => {
			root.unmount()
			raiz.remove()
			await new Promise(r => setTimeout(r, 50))
		}
		return { raiz, router, sino: () => sino() as HTMLButtonElement, desmontar }
	}

	it('o aviso que chega balança o sino e mostra o número; o Esc fecha o painel, com tudo lido', async () => {
		const caixa = criarCaixaDeAvisos(null)
		const t = await montarOExplorar(caixa)
		try {
			expect(t.sino().getAttribute('aria-label')).toBe('Notificações')
			expect(t.raiz.querySelector('.sino-balancando')).toBeNull()
			caixa.receber([visitaAmanha])
			await esperarAte(() => t.sino().getAttribute('aria-label') === '1 notificação nova')
			await esperarAte(() => t.raiz.querySelector('.sino-balancando'))
			t.sino().click()
			await esperarAte(() => t.raiz.querySelector('#painel-de-notificacoes'))
			expect(t.raiz.querySelector('#painel-de-notificacoes')?.textContent).toContain('Sua visita é amanhã')
			// aberto, ainda não lido: a marca do novo aparece no painel
			expect(naoLidos(caixa.avisos())).toBe(1)
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
			await esperarAte(() => !t.raiz.querySelector('#painel-de-notificacoes'))
			expect(naoLidos(caixa.avisos())).toBe(0)
			expect(t.sino().getAttribute('aria-label')).toBe('Notificações')
			expect(document.activeElement).toBe(t.sino())
		} finally {
			await t.desmontar()
		}
	})

	it('com o movimento reduzido, o número aparece e o sino não balança', async () => {
		const original = window.matchMedia
		window.matchMedia = ((consulta: string) => ({
			matches: consulta.includes('reduce'),
			addEventListener: () => {},
			removeEventListener: () => {},
		})) as unknown as typeof window.matchMedia
		const caixa = criarCaixaDeAvisos(null)
		const t = await montarOExplorar(caixa)
		try {
			caixa.receber([visitaAmanha])
			await esperarAte(() => t.sino().getAttribute('aria-label') === '1 notificação nova')
			await assentar()
			expect(t.raiz.querySelector('.sino-balancando')).toBeNull()
		} finally {
			window.matchMedia = original
			await t.desmontar()
		}
	})

	/**
	 * revisar-pr §9 e §6: o painel cobre a busca. O Tab que sai do painel para a busca a deixaria escondida debaixo dele,
	 * e o Esc que outro controle já usou não fecha o painel junto.
	 */
	it('o foco que sai do sino e do painel fecha o painel; o Esc já usado por outro controle, não', async () => {
		const caixa = criarCaixaDeAvisos(null)
		caixa.receber([visitaAmanha])
		const t = await montarOExplorar(caixa)
		try {
			t.sino().click()
			const aviso = await esperarAte(() =>
				t.raiz.querySelector<HTMLButtonElement>('#painel-de-notificacoes li button'),
			)
			const usado = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
			usado.preventDefault()
			document.dispatchEvent(usado)
			await assentar()
			expect(t.raiz.querySelector('#painel-de-notificacoes')).not.toBeNull()
			// dentro do painel, o foco anda sem fechar
			aviso.focus()
			await assentar()
			expect(t.raiz.querySelector('#painel-de-notificacoes')).not.toBeNull()
			t.raiz.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
			await esperarAte(() => !t.raiz.querySelector('#painel-de-notificacoes'))
			expect(naoLidos(caixa.avisos())).toBe(0)
		} finally {
			await t.desmontar()
		}
	})

	it('o toque fora fecha o painel; tocar num aviso leva à Minha compra', async () => {
		const caixa = criarCaixaDeAvisos(null)
		caixa.receber([visitaAmanha])
		const t = await montarOExplorar(caixa)
		try {
			t.sino().click()
			await esperarAte(() => t.raiz.querySelector('#painel-de-notificacoes'))
			t.raiz.querySelector('h1')?.dispatchEvent(new Event('pointerdown', { bubbles: true }))
			await esperarAte(() => !t.raiz.querySelector('#painel-de-notificacoes'))
			t.sino().click()
			const aviso = await esperarAte(() =>
				t.raiz.querySelector<HTMLButtonElement>('#painel-de-notificacoes li button'),
			)
			aviso.click()
			await esperarAte(() => t.router.state.location.pathname === '/minha-compra')
			expect(naoLidos(caixa.avisos())).toBe(0)
		} finally {
			await t.desmontar()
		}
	})
})
