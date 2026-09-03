'use client'

import { type ReactNode, useEffect, useRef } from 'react'

/**
 * A trilha do mapa.
 *
 * Desenha a linha verde conforme a pessoa desce e acende cada marco quando ele chega.
 * É enfeite por cima do estado estático: o atributo `data-mapa="ligado"` só aparece depois
 * de montar, então sem JavaScript e com movimento reduzido a trilha já nasce inteira e
 * todos os marcos acesos — que é a leitura correta, não uma versão degradada.
 *
 * Escreve `--p-trilha` de 0 a 1 num laço de `requestAnimationFrame` ligado e desligado por
 * `IntersectionObserver`: laço permanente gastaria bateria a página inteira.
 */
export function Mapa({ children }: { children: ReactNode }) {
	const trilha = useRef<HTMLDivElement>(null)

	useEffect(() => {
		const alvo = trilha.current
		if (!alvo) return
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

		alvo.dataset.mapa = 'ligado'
		const marcos = Array.from(alvo.querySelectorAll<HTMLElement>('[data-marco]'))
		for (const marco of marcos) marco.dataset.alcancado = 'false'

		let ativo = false
		let quadro = 0

		const escreve = () => {
			const r = alvo.getBoundingClientRect()
			// a trilha enche ate a altura do olhar, nao ate o topo da tela: encher no topo
			// deixaria a linha sempre adiantada em relacao ao marco que a pessoa esta lendo
			const olhar = window.innerHeight * 0.62
			const p = Math.min(1, Math.max(0, (olhar - r.top) / r.height))
			alvo.style.setProperty('--p-trilha', p.toFixed(4))
			if (ativo) quadro = requestAnimationFrame(escreve)
		}

		const laco = new IntersectionObserver(([entrada]) => {
			ativo = entrada.isIntersecting
			if (ativo) quadro = requestAnimationFrame(escreve)
			else cancelAnimationFrame(quadro)
		})
		laco.observe(alvo)

		const acende = new IntersectionObserver(
			entradas => {
				for (const entrada of entradas) {
					if (entrada.isIntersecting) (entrada.target as HTMLElement).dataset.alcancado = 'true'
				}
			},
			{ rootMargin: '-20% 0px -35% 0px' },
		)
		for (const marco of marcos) acende.observe(marco)

		return () => {
			laco.disconnect()
			acende.disconnect()
			cancelAnimationFrame(quadro)
			delete alvo.dataset.mapa
			for (const marco of marcos) delete marco.dataset.alcancado
		}
	}, [])

	return (
		<div className="mapa-trilha" ref={trilha}>
			<span className="mapa-linha" aria-hidden="true" />
			{children}
		</div>
	)
}
