'use client'

import { useEffect, useState } from 'react'

/**
 * Decide se a página anima.
 *
 * Respeita `prefers-reduced-motion`, que no Windows vem ligado quando as animações do
 * sistema estão desligadas. `?motion=1` força o movimento e `?motion=0` força o contrário —
 * necessário porque quem revisa design pode ter a preferência ativa na própria máquina e
 * concluir, errado, que a animação não foi implementada.
 *
 * Começa em `true` para servidor e cliente renderizarem a mesma marcação; o efeito corrige
 * na montagem, antes de qualquer temporizador começar.
 */
export function useMovimento(): boolean {
	const [movimento, setMovimento] = useState(true)

	useEffect(() => {
		// No efeito, o endereço já é o desta página; e o `?motion` vale para a página inteira, não por tela.
		const forcado = new URLSearchParams(window.location.search).get('motion')
		if (forcado === '1') {
			document.documentElement.classList.add('forca-motion')
			setMovimento(true)
			return
		}
		if (forcado === '0') {
			setMovimento(false)
			return
		}

		const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
		const aplicar = () => setMovimento(!mq.matches)
		aplicar()
		mq.addEventListener('change', aplicar)
		return () => mq.removeEventListener('change', aplicar)
	}, [])

	return movimento
}

/** Executa `passo` a cada `intervalo`, e para quando `ativo` for falso. */
export function useIntervalo(passo: () => void, intervalo: number, ativo: boolean) {
	useEffect(() => {
		if (!ativo) return
		const id = window.setInterval(passo, intervalo)
		return () => window.clearInterval(id)
	}, [passo, intervalo, ativo])
}
