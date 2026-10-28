import { useEffect, useReducer } from 'react'
import { useMovimentoReduzido } from './movimento'

/** Quanto cada página fica na tela antes de o carrossel trocar sozinho (task 119: 3 s). */
export const INTERVALO_DO_CARROSSEL_MS = 3000

export interface EstadoDoCarrossel {
	pagina: number
	/**
	 * Quantos gestos a pessoa já fez (toque, arrasto, pontinho). Muda a cada gesto, mesmo com a página igual (uma
	 * página só): é o que o efeito do relógio observa para recomeçar a contagem do zero.
	 */
	gestos: number
	/** A última troca foi da pessoa, não do tempo: o leitor de tela a anuncia até a próxima troca sozinha. */
	porGesto: boolean
	/**
	 * O que segura a troca: o dedo na tela (task 113) e o foco do teclado dentro do carrossel (o padrão de carrossel
	 * da WAI-ARIA). Cada um solta por si: o dedo que sai com o foco ainda dentro não solta o carrossel.
	 */
	segurando: { dedo: boolean; foco: boolean }
}

export type EventoDoCarrossel =
	| { tipo: 'TEMPO' }
	| { tipo: 'IR'; pagina: number }
	| { tipo: 'TOCAR' }
	| { tipo: 'ARRASTAR'; para: 'proxima' | 'anterior' }
	| { tipo: 'SEGURAR'; por: 'dedo' | 'foco' }
	| { tipo: 'SOLTAR'; por: 'dedo' | 'foco' }

export function estadoInicial(pagina = 0): EstadoDoCarrossel {
	return { pagina, gestos: 0, porGesto: false, segurando: { dedo: false, foco: false } }
}

const segurado = (estado: EstadoDoCarrossel) => estado.segurando.dedo || estado.segurando.foco

const porGesto = (estado: EstadoDoCarrossel, pagina: number): EstadoDoCarrossel => ({
	...estado,
	pagina,
	gestos: estado.gestos + 1,
	porGesto: true,
})

/**
 * O tempo que vence com algo segurando não troca: o temporizador pode disparar no mesmo instante do toque. O gesto
 * troca sempre, e dá a volta nas pontas. A página que não existe não muda nada.
 */
export function proximoEstado(
	estado: EstadoDoCarrossel,
	evento: EventoDoCarrossel,
	total: number,
): EstadoDoCarrossel {
	switch (evento.tipo) {
		case 'TEMPO':
			return segurado(estado) ? estado : { ...estado, pagina: (estado.pagina + 1) % total, porGesto: false }
		case 'IR':
			return evento.pagina >= 0 && evento.pagina < total ? porGesto(estado, evento.pagina) : estado
		case 'TOCAR':
			return porGesto(estado, (estado.pagina + 1) % total)
		case 'ARRASTAR':
			return porGesto(estado, (estado.pagina + (evento.para === 'proxima' ? 1 : -1) + total) % total)
		case 'SEGURAR':
			return { ...estado, segurando: { ...estado.segurando, [evento.por]: true } }
		case 'SOLTAR':
			return { ...estado, segurando: { ...estado.segurando, [evento.por]: false } }
	}
}

/** Menos que isto entre o pouso e a soltura do dedo é toque (px). */
const LIMITE_DO_TOQUE_PX = 10
/** O dedo que fica mais que isto parado na tela só segurou o carrossel: soltar não passa a página (ms). */
const LIMITE_DE_DURACAO_DO_TOQUE_MS = 500
/** Mais que isto na horizontal, e mais que na vertical, é arrasto (px). */
const LIMITE_DO_ARRASTO_PX = 40

/**
 * O que o dedo fez entre o pouso (`inicio`) e a soltura (`fim`, `duracaoMs` depois): toque (curto e parado), arrasto
 * (para a esquerda passa, para a direita volta) ou nada, que é a rolagem na vertical, o movimento no meio do caminho e
 * o dedo que ficou parado tempo demais.
 */
export function gestoDoPonteiro(
	inicio: { x: number; y: number },
	fim: { x: number; y: number },
	duracaoMs: number,
): 'toque' | 'proxima' | 'anterior' | null {
	const dx = fim.x - inicio.x
	const dy = fim.y - inicio.y
	if (Math.hypot(dx, dy) < LIMITE_DO_TOQUE_PX && duracaoMs < LIMITE_DE_DURACAO_DO_TOQUE_MS) return 'toque'
	if (Math.abs(dx) > LIMITE_DO_ARRASTO_PX && Math.abs(dx) > Math.abs(dy))
		return dx < 0 ? 'proxima' : 'anterior'
	return null
}

/** Com o movimento reduzido nada anda sozinho: a pessoa troca pelos pontinhos e pelo gesto. */
export function trocaSozinho(
	estado: EstadoDoCarrossel,
	{ total, movimentoReduzido }: { total: number; movimentoReduzido: boolean },
): boolean {
	return !movimentoReduzido && total > 1 && !segurado(estado)
}

/**
 * O carrossel com o relógio: cada página nova (pelo tempo ou pelo gesto), cada gesto (mesmo com a página igual) e cada
 * soltura começam a contagem do zero. `girar` falso deixa a página parada, para a story medida na régua.
 */
export function useCarrossel(total: number, { paginaInicial = 0, girar = true } = {}) {
	const movimentoReduzido = useMovimentoReduzido()
	const [estado, enviar] = useReducer(
		(atual: EstadoDoCarrossel, evento: EventoDoCarrossel) => proximoEstado(atual, evento, total),
		paginaInicial,
		estadoInicial,
	)
	const girando = girar && trocaSozinho(estado, { total, movimentoReduzido })
	// biome-ignore lint/correctness/useExhaustiveDependencies: página e gestos entram para a contagem recomeçar a cada troca e a cada gesto
	useEffect(() => {
		if (!girando) return
		const relogio = setTimeout(() => enviar({ tipo: 'TEMPO' }), INTERVALO_DO_CARROSSEL_MS)
		return () => clearTimeout(relogio)
	}, [girando, estado.pagina, estado.gestos])
	return { pagina: estado.pagina, girando, porGesto: estado.porGesto, movimentoReduzido, enviar }
}
