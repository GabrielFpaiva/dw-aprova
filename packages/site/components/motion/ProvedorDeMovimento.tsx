'use client'

import { usePathname } from 'next/navigation'
import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { querMovimento } from '@/lib/movimento'

/**
 * O movimento das rotas da landing: a classe `js-motion` no `<html>`.
 *
 * O script em linha do layout (`SCRIPT_DE_MOVIMENTO`) já pôs a classe antes da primeira pintura;
 * aqui ela é confirmada na hidratação (`data-motion-pronto`, que impede o script de desistir),
 * ligada quando se chega de uma rota sem o script (o Hub) e acompanha o movimento reduzido se a
 * pessoa o mudar com a página aberta. Se o script já desistiu, a página ficou parada à vista de
 * quem lê, e continua assim: sem a classe.
 *
 * O layout fica montado entre as rotas da landing, então a decisão se refaz a cada rota: o
 * `?motion=1` é do endereço, e a rota seguinte sem ele volta à preferência do sistema.
 *
 * A rolagem é a nativa. O Lenis (rolagem suave) saiu em 27/10: ele move a janela pela thread
 * principal a cada quadro, e medido rolando a home ele quadruplicava a pintura (~1070 ms contra
 * ~260 ms) e o JavaScript (~190 ms contra ~45 ms); a rolagem engasgava.
 */
export function ProvedorDeMovimento({ children }: { children: ReactNode }) {
	const rota = usePathname()
	const aplicarRef = useRef<() => void>(() => {})

	useLayoutEffect(() => {
		const html = document.documentElement
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)')

		const aplicar = () => {
			const { ligar, forcar } = querMovimento(window.location.search, mq.matches)
			const anima = ligar && !('motionDesistiu' in html.dataset)
			html.classList.toggle('forca-motion', forcar)
			html.classList.toggle('js-motion', anima)
		}
		aplicarRef.current = aplicar

		html.dataset.motionPronto = ''
		aplicar()
		mq.addEventListener('change', aplicar)
		return () => {
			mq.removeEventListener('change', aplicar)
			html.classList.remove('js-motion', 'forca-motion')
		}
	}, [])

	// biome-ignore lint/correctness/useExhaustiveDependencies: a rota é o gatilho; o endereço novo é lido do `location`
	useLayoutEffect(() => {
		aplicarRef.current()
	}, [rota])

	return children
}
