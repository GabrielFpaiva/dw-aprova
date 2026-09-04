'use client'

import { type ReactNode, useEffect, useRef } from 'react'

/**
 * A trilha do mapa.
 *
 * Acende cada capítulo no instante em que a linha chega nele — como uma linha do tempo se
 * preenchendo.
 *
 * A linha e os capítulos saem do MESMO número. Um `IntersectionObserver` separado para
 * acender os pontos parece equivalente e não é: são dois mecanismos com limiares
 * diferentes, e o ponto acabava acendendo antes ou depois de a linha encostar nele. Aqui a
 * posição de cada marco vira uma fração da trilha, e ele acende quando o progresso passa
 * dessa fração.
 *
 * Sobre movimento reduzido: a revelação continua acontecendo, só que por opacidade e sem
 * deslocamento. A §9 da spec remove parallax, pinagem e desenho progressivo, mas mantém
 * "transições de opacidade opcionais abaixo de 150ms" — desligar a revelação inteira era
 * corrigir demais, e deixava quem tem animações desligadas no sistema ver os três capítulos
 * de uma vez. Quem decide o quê anima é o CSS; aqui só se anota qual é o estado.
 */
export function Mapa({ children }: { children: ReactNode }) {
	const trilha = useRef<HTMLDivElement>(null)

	useEffect(() => {
		const alvo = trilha.current
		if (!alvo) return

		const preferencia = window.matchMedia('(prefers-reduced-motion: reduce)')
		const anota = () => {
			alvo.dataset.movimento = preferencia.matches ? 'reduzido' : 'pleno'
		}
		anota()
		preferencia.addEventListener('change', anota)

		alvo.dataset.mapa = 'ligado'
		const marcos = Array.from(alvo.querySelectorAll<HTMLElement>('[data-marco]'))
		for (const marco of marcos) marco.dataset.alcancado = 'false'

		let ativo = false
		let quadro = 0
		/** fração da trilha em que o ponto de cada marco está. Recalculada quando o layout muda. */
		let fracoes: number[] = []

		const remede = () => {
			const alturaTrilha = alvo.offsetHeight || 1
			fracoes = marcos.map(marco => {
				const ponto = marco.querySelector<HTMLElement>('.marco-ponto')
				const centro = (ponto?.offsetTop ?? 0) + (ponto?.offsetHeight ?? 0) / 2
				return (marco.offsetTop + centro) / alturaTrilha
			})
		}

		const escreve = () => {
			const r = alvo.getBoundingClientRect()
			// a trilha enche ate a altura do olhar, nao ate o topo da tela: encher no topo
			// deixaria a linha sempre adiantada em relacao ao capitulo que a pessoa esta lendo
			const olhar = window.innerHeight * 0.62
			const p = Math.min(1, Math.max(0, (olhar - r.top) / r.height))
			alvo.style.setProperty('--p-trilha', p.toFixed(4))
			for (let i = 0; i < marcos.length; i++) {
				const alcancado = String(p >= fracoes[i])
				if (marcos[i].dataset.alcancado !== alcancado) marcos[i].dataset.alcancado = alcancado
			}
			if (ativo) quadro = requestAnimationFrame(escreve)
		}

		remede()

		const laco = new IntersectionObserver(([entrada]) => {
			ativo = entrada.isIntersecting
			if (ativo) quadro = requestAnimationFrame(escreve)
			else cancelAnimationFrame(quadro)
		})
		laco.observe(alvo)

		// as fracoes dependem da altura renderizada: fonte que chega tarde ou giro de tela
		// mudam o layout e deixariam os capitulos acendendo no lugar errado
		const redimensiona = new ResizeObserver(remede)
		redimensiona.observe(alvo)

		return () => {
			laco.disconnect()
			redimensiona.disconnect()
			preferencia.removeEventListener('change', anota)
			cancelAnimationFrame(quadro)
			delete alvo.dataset.mapa
			delete alvo.dataset.movimento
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
