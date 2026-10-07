'use client'

import Lenis from 'lenis'
import { type ReactNode, useLayoutEffect } from 'react'
import { querMovimento } from '@/lib/movimento'
import 'lenis/dist/lenis.css'

/**
 * O movimento das rotas da landing: a rolagem suave (Lenis) e a classe `js-motion` no `<html>`.
 *
 * O script em linha do layout (`SCRIPT_DE_MOVIMENTO`) já pôs a classe antes da primeira pintura;
 * aqui ela é confirmada na hidratação (`data-motion-pronto`, que impede o script de desistir),
 * ligada quando se chega de uma rota sem o script (o Hub) e acompanha o movimento reduzido se a
 * pessoa o mudar com a página aberta. Se o script já desistiu, a página ficou parada à vista de
 * quem lê, e continua assim.
 *
 * O Lenis só suaviza a roda do mouse e o trackpad: a rolagem continua sendo a da janela, então o
 * `useScroll` do motion, o `IntersectionObserver` da barra e o `scrollTo` da troca de rota
 * enxergam a mesma posição. No toque fica a rolagem nativa (`syncTouch` desligado).
 */
export function ProvedorDeMovimento({ children }: { children: ReactNode }) {
	useLayoutEffect(() => {
		const html = document.documentElement
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
		let lenis: Lenis | null = null

		const aplicar = () => {
			const { ligar, forcar } = querMovimento(window.location.search, mq.matches)
			if (forcar) html.classList.add('forca-motion')
			html.classList.toggle('js-motion', ligar && !('motionDesistiu' in html.dataset))
			if (ligar && !lenis) lenis = new Lenis({ autoRaf: true, lerp: 0.1, stopInertiaOnNavigate: true })
			if (!ligar && lenis) {
				lenis.destroy()
				lenis = null
			}
		}

		html.dataset.motionPronto = ''
		aplicar()
		mq.addEventListener('change', aplicar)
		return () => {
			mq.removeEventListener('change', aplicar)
			lenis?.destroy()
			html.classList.remove('js-motion')
		}
	}, [])

	return children
}
