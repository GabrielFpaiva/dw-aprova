import * as React from 'react'
import { isValidElement, type ReactElement, type ReactNode } from 'react'

/**
 * Sem DOM nos testes do site (nem `happy-dom` nem testing-library no repo): o componente roda num dispatcher de hooks
 * mínimo, como no `BarraDeFiltros.test.tsx` e no `CardImovel.test.tsx`, mas aqui com o ciclo inteiro: o `useState`
 * re-renderiza, os efeitos rodam (e limpam) quando as dependências mudam, e os timers são os de verdade. Serve a quem
 * precisa ver uma sequência no tempo (digitar, esperar o atraso, limpar), que o `renderToStaticMarkup` não vê.
 *
 * O componente roda como função, então os filhos não são expandidos: `elementos` e `porSlot` leem a árvore devolvida, e
 * quem quer ver um filho renderizado chama o filho como função, dentro do mesmo componente, com as props que achou.
 */
const internos = (
	React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }
).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE

interface EfeitoMontado {
	dependencias: readonly unknown[] | undefined
	limpar: undefined | (() => void)
}

type Dependencias = readonly unknown[] | undefined

const mudou = (antes: Dependencias, agora: Dependencias) =>
	antes === undefined ||
	agora === undefined ||
	antes.length !== agora.length ||
	antes.some((valor, i) => !Object.is(valor, agora[i]))

export interface ComponenteMontado {
	/** O que o componente devolveu na última renderização. */
	readonly arvore: ReactNode
	/** Roda as limpezas dos efeitos, como o desmonte. */
	desmontar: () => void
}

/**
 * Um `document` mínimo enquanto o componente e os efeitos rodam: os vigias de foco das listas (125-B, C-14) assinam o
 * `focusin` e leem `activeElement` e `body`. Sem DOM não há foco, então o vigia não age; o `document` some no fim, para
 * os testes de `renderToStaticMarkup` seguirem sem DOM. Com um `document` de verdade, nada muda.
 */
function porDocumentoMinimo(): () => void {
	const global = globalThis as { document?: unknown }
	if (global.document !== undefined) return () => {}
	global.document = { addEventListener() {}, removeEventListener() {}, activeElement: null, body: {} }
	return () => {
		delete global.document
	}
}

export function montarSemDom<P>(componente: (props: P) => ReactNode, props: P): ComponenteMontado {
	const slots: unknown[] = []
	const efeitos: EfeitoMontado[] = []
	let arvore: ReactNode = null
	let renderizando = false
	let outraVez = false

	function renderizar() {
		if (renderizando) {
			outraVez = true
			return
		}
		renderizando = true
		const tirarDocumento = porDocumentoMinimo()
		try {
			do {
				outraVez = false
				let i = 0
				let e = 0
				const aRodar: {
					indice: number
					criar: () => undefined | (() => void)
					dependencias: Dependencias
				}[] = []
				const efeito = (criar: () => undefined | (() => void), dependencias?: Dependencias) => {
					const indice = e++
					if (mudou(efeitos[indice]?.dependencias, dependencias)) aRodar.push({ indice, criar, dependencias })
				}
				const guardar = <T>(inicial: () => T): { k: number; valor: T } => {
					const k = i++
					if (!(k in slots)) slots[k] = inicial()
					return { k, valor: slots[k] as T }
				}
				const anterior = internos.H
				internos.H = {
					useState: (inicial: unknown) => {
						const { k, valor } = guardar(() => (typeof inicial === 'function' ? inicial() : inicial))
						return [
							valor,
							(novo: unknown) => {
								const proximo = typeof novo === 'function' ? novo(slots[k]) : novo
								if (Object.is(proximo, slots[k])) return
								slots[k] = proximo
								renderizar()
							},
						]
					},
					useRef: (inicial: unknown) => guardar(() => ({ current: inicial })).valor,
					useMemo: (calcular: () => unknown, dependencias: Dependencias) => {
						const k = i++
						const guardado = slots[k] as { dependencias: Dependencias; valor: unknown } | undefined
						if (guardado && !mudou(guardado.dependencias, dependencias)) return guardado.valor
						const novo = { dependencias, valor: calcular() }
						slots[k] = novo
						return novo.valor
					},
					useCallback: (funcao: unknown, dependencias: Dependencias) => {
						const k = i++
						const guardado = slots[k] as { dependencias: Dependencias; valor: unknown } | undefined
						if (guardado && !mudou(guardado.dependencias, dependencias)) return guardado.valor
						slots[k] = { dependencias, valor: funcao }
						return funcao
					},
					useId: () => `id${i++}`,
					useEffect: efeito,
					useLayoutEffect: efeito,
					useContext: (contexto: { _currentValue: unknown }) => contexto._currentValue,
				}
				try {
					arvore = componente(props)
				} finally {
					internos.H = anterior
				}
				for (const { indice, criar, dependencias } of aRodar) {
					efeitos[indice]?.limpar?.()
					efeitos[indice] = { dependencias, limpar: criar() }
				}
			} while (outraVez)
		} finally {
			renderizando = false
			tirarDocumento()
		}
	}

	renderizar()
	return {
		get arvore() {
			return arvore
		},
		desmontar: () => {
			const tirarDocumento = porDocumentoMinimo()
			try {
				for (const montado of efeitos) montado?.limpar?.()
			} finally {
				tirarDocumento()
			}
		},
	}
}

export type Elemento = ReactElement<Record<string, unknown>>

/** Todo elemento da árvore, em profundidade (o que o componente devolveu, sem expandir os filhos). */
export function elementos(no: ReactNode): Elemento[] {
	if (Array.isArray(no)) return no.flatMap(elementos)
	if (!isValidElement(no)) return []
	const el = no as Elemento
	return [el, ...elementos(el.props.children as ReactNode)]
}

export const porSlot = (arvore: ReactNode, slot: string) =>
	elementos(arvore).filter(el => el.props['data-slot'] === slot)

/** Os elementos de um componente, pela identidade da função. */
export const doTipo = (arvore: ReactNode, tipo: unknown) => elementos(arvore).filter(el => el.type === tipo)

/** As props do primeiro elemento de um componente, com o tipo das props que ele declara. */
export function propsDoTipo<P>(arvore: ReactNode, tipo: (props: P) => ReactNode): P | undefined {
	return doTipo(arvore, tipo)[0]?.props as P | undefined
}

/** Chama o handler de uma prop; sem ele, o `TypeError` derruba o teste, como deve. */
export const chamar = (handler: unknown, ...args: unknown[]) =>
	(handler as (...a: unknown[]) => void)(...args)

/** O clique no botão: o `onClick` do elemento, com um evento cujo `closest` não acha barra nenhuma. */
export const clicar = (el: Elemento | undefined) =>
	chamar(el?.props.onClick, { currentTarget: { closest: () => null } })

export const esperar = (ms: number) => new Promise<void>(resolver => setTimeout(resolver, ms))
