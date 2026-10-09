'use client'

import Lenis from 'lenis'
import { usePathname } from 'next/navigation'
import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { lenisSuavizaOGesto, querMovimento } from '@/lib/movimento'
import 'lenis/dist/lenis.css'

/**
 * O movimento das rotas da landing: a rolagem suave (Lenis) e a classe `js-motion` no `<html>`.
 *
 * O script em linha do layout (`SCRIPT_DE_MOVIMENTO`) já pôs a classe antes da primeira pintura;
 * aqui ela é confirmada na hidratação (`data-motion-pronto`, que impede o script de desistir),
 * ligada quando se chega de uma rota sem o script (o Hub) e acompanha o movimento reduzido se a
 * pessoa o mudar com a página aberta. Se o script já desistiu, a página ficou parada à vista de
 * quem lê, e continua assim: sem a classe e sem a rolagem suave.
 *
 * O layout fica montado entre as rotas da landing, então a decisão se refaz a cada rota: o
 * `?motion=1` é do endereço, e a rota seguinte sem ele volta à preferência do sistema.
 *
 * O Lenis só suaviza a roda do mouse e o trackpad: a rolagem continua sendo a da janela, então o
 * `useScroll` do motion, o `IntersectionObserver` da barra e o `scrollTo` da troca de rota
 * enxergam a mesma posição. No toque fica a rolagem nativa (`syncTouch` desligado), e o gesto de
 * lado do trackpad também (`lenisSuavizaOGesto`).
 */
export function ProvedorDeMovimento({ children }: { children: ReactNode }) {
	const rota = usePathname()
	const aplicarRef = useRef<() => void>(() => {})

	useLayoutEffect(() => {
		const html = document.documentElement
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
		let lenis: Lenis | null = null

		const aplicar = () => {
			const { ligar, forcar } = querMovimento(window.location.search, mq.matches)
			const anima = ligar && !('motionDesistiu' in html.dataset)
			html.classList.toggle('forca-motion', forcar)
			html.classList.toggle('js-motion', anima)
			if (anima && !lenis)
				lenis = new Lenis({
					autoRaf: true,
					lerp: 0.1,
					stopInertiaOnNavigate: true,
					virtualScroll: lenisSuavizaOGesto,
				})
			if (!anima && lenis) {
				lenis.destroy()
				lenis = null
			}
		}
		aplicarRef.current = aplicar

		html.dataset.motionPronto = ''
		aplicar()
		mq.addEventListener('change', aplicar)
		return () => {
			mq.removeEventListener('change', aplicar)
			lenis?.destroy()
			html.classList.remove('js-motion', 'forca-motion')
		}
	}, [])

	// biome-ignore lint/correctness/useExhaustiveDependencies: a rota é o gatilho; o endereço novo é lido do `location`
	useLayoutEffect(() => {
		aplicarRef.current()
	}, [rota])

	return children
}
