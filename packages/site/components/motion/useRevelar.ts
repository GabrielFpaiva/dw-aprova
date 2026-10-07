'use client'

import { type RefObject, useEffect } from 'react'

/**
 * Marca o elemento com `data-revelado` quando ele entra na tela, uma vez só. Quem anima é o CSS
 * (`styles/movimento.css`): o estado escondido só existe debaixo da `html.js-motion` e sem o
 * atributo, então sem JavaScript, ou com movimento reduzido, o elemento já nasce no lugar.
 *
 * Entra quando o topo passa de 85% da altura da tela: no limiar 0, um bloco mais alto que a tela
 * também entra (com um limiar de área, ele nunca chegaria lá).
 */
export function useRevelar(ref: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const el = ref.current
		if (!el || 'revelado' in el.dataset) return
		const vigia = new IntersectionObserver(
			([entrada]) => {
				if (!entrada.isIntersecting) return
				el.dataset.revelado = ''
				vigia.disconnect()
			},
			{ rootMargin: '0px 0px -15% 0px', threshold: 0 },
		)
		vigia.observe(el)
		return () => vigia.disconnect()
	}, [ref])
}
