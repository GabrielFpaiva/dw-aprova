import { useEffect, useReducer, useSyncExternalStore } from 'react'

/** Quanto cada página fica na tela antes de o carrossel trocar sozinho: o tempo de ler a frase e o apoio. */
export const INTERVALO_DO_CARROSSEL_MS = 6000

export interface EstadoDoCarrossel {
	pagina: number
	/**
	 * O que segura a troca: o dedo na tela (task 113) e o foco do teclado dentro do carrossel (o padrão de carrossel
	 * da WAI-ARIA). Cada um solta por si: o dedo que sai com o foco ainda dentro não solta o carrossel.
	 */
	segurando: { dedo: boolean; foco: boolean }
}

export type EventoDoCarrossel =
	| { tipo: 'TEMPO' }
	| { tipo: 'IR'; pagina: number }
	| { tipo: 'SEGURAR'; por: 'dedo' | 'foco' }
	| { tipo: 'SOLTAR'; por: 'dedo' | 'foco' }

export function estadoInicial(pagina = 0): EstadoDoCarrossel {
	return { pagina, segurando: { dedo: false, foco: false } }
}

const segurado = (estado: EstadoDoCarrossel) => estado.segurando.dedo || estado.segurando.foco

/**
 * O tempo que vence com algo segurando não troca: o temporizador pode disparar no mesmo instante do toque. A página
 * que não existe não muda nada.
 */
export function proximoEstado(
	estado: EstadoDoCarrossel,
	evento: EventoDoCarrossel,
	total: number,
): EstadoDoCarrossel {
	switch (evento.tipo) {
		case 'TEMPO':
			return segurado(estado) ? estado : { ...estado, pagina: (estado.pagina + 1) % total }
		case 'IR':
			return evento.pagina >= 0 && evento.pagina < total ? { ...estado, pagina: evento.pagina } : estado
		case 'SEGURAR':
			return { ...estado, segurando: { ...estado.segurando, [evento.por]: true } }
		case 'SOLTAR':
			return { ...estado, segurando: { ...estado.segurando, [evento.por]: false } }
	}
}

/** Com o movimento reduzido nada anda sozinho: a pessoa troca pelos pontinhos. */
export function trocaSozinho(
	estado: EstadoDoCarrossel,
	{ total, movimentoReduzido }: { total: number; movimentoReduzido: boolean },
): boolean {
	return !movimentoReduzido && total > 1 && !segurado(estado)
}

const MOVIMENTO_REDUZIDO = '(prefers-reduced-motion: reduce)'

function assinarMovimento(avisar: () => void): () => void {
	const consulta = window.matchMedia?.(MOVIMENTO_REDUZIDO)
	consulta?.addEventListener('change', avisar)
	return () => consulta?.removeEventListener('change', avisar)
}

/** A preferência do aparelho por menos movimento, e a troca dela com a tela aberta. Fora do navegador, não. */
export function useMovimentoReduzido(): boolean {
	return useSyncExternalStore(
		assinarMovimento,
		() => window.matchMedia?.(MOVIMENTO_REDUZIDO).matches ?? false,
		() => false,
	)
}

/**
 * O carrossel com o relógio: cada página nova (pelo tempo ou pelo toque) e cada soltura começam a contagem do zero.
 * `girar` falso deixa a página parada, para a story medida na régua.
 */
export function useCarrossel(total: number, { paginaInicial = 0, girar = true } = {}) {
	const movimentoReduzido = useMovimentoReduzido()
	const [estado, enviar] = useReducer(
		(atual: EstadoDoCarrossel, evento: EventoDoCarrossel) => proximoEstado(atual, evento, total),
		paginaInicial,
		estadoInicial,
	)
	const girando = girar && trocaSozinho(estado, { total, movimentoReduzido })
	// biome-ignore lint/correctness/useExhaustiveDependencies: a página entra para a contagem recomeçar a cada troca
	useEffect(() => {
		if (!girando) return
		const relogio = setTimeout(() => enviar({ tipo: 'TEMPO' }), INTERVALO_DO_CARROSSEL_MS)
		return () => clearTimeout(relogio)
	}, [girando, estado.pagina])
	return { pagina: estado.pagina, girando, movimentoReduzido, enviar }
}
