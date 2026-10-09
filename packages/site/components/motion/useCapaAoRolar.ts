'use client'

import { type MotionValue, useScroll, useTransform } from 'motion/react'
import type { RefObject } from 'react'

/** Até onde a capa encolhe: recuo das bordas, em % da própria caixa, e o raio do cartão. */
export const CARTAO = { lados: 4, topo: 3, raio: 24 } as const

/** O recorte da capa num ponto da rolagem dela (0 = no topo, 1 = já saiu por cima). */
export function recorteDaCapa(p: number): string {
	// chega ao cartão inteiro em 80% da saída: no fim a capa já está quase toda fora da tela
	const k = Math.min(1, Math.max(0, p / 0.8))
	const r = (n: number) => Math.round(n * 100) / 100
	return `inset(${r(k * CARTAO.topo)}% ${r(k * CARTAO.lados)}% ${r(k * CARTAO.topo)}% ${r(k * CARTAO.lados)}% round ${r(k * CARTAO.raio)}px)`
}

/**
 * A saída das capas de foto (o hero da home e a abertura das internas): enquanto a página rola
 * para fora da capa, a foto vira um cartão de cantos redondos, anda mais devagar que a página e
 * cresce um pouco por dentro, e o texto some subindo. A seção seguinte passa por cima.
 *
 * Nada fica preso: a capa tem uma tela de altura e o efeito dura a saída dela.
 */
export function useCapaAoRolar(ref: RefObject<HTMLElement | null>): {
	palcoY: MotionValue<string>
	recorte: MotionValue<string>
	fotoEscala: MotionValue<number>
	textoOpacidade: MotionValue<number>
	textoY: MotionValue<string>
} {
	const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start start', 'end start'] })
	return {
		palcoY: useTransform(p, [0, 1], ['0%', '30%']),
		recorte: useTransform(p, recorteDaCapa),
		fotoEscala: useTransform(p, [0, 1], [1, 1.12]),
		// faixa de ponta a ponta (ver o comentário do antigo Hero.tsx): numa faixa parcial a
		// opacidade acelerada pelo navegador voltava ao valor de base no fim
		textoOpacidade: useTransform(p, [0, 0.45, 1], [1, 0, 0]),
		textoY: useTransform(p, [0, 1], ['0%', '-40%']),
	}
}
