'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { FAIXAS } from '@/lib/corretores'

/** Quanto da faixa já foi percorrido, de 0 a 1. */
const fatia = (faixa: readonly [number, number], progresso: number) => {
	const [inicio, fim] = faixa
	return Math.min(1, Math.max(0, (progresso - inicio) / (fim - inicio)))
}

/**
 * Liga o modo cinematográfico.
 *
 * É enfeite por cima do estado estático, nunca o portão dele: o atributo
 * `data-narrativa="ligada"` só aparece depois da montagem, então sem JavaScript, com
 * movimento reduzido e antes da hidratação a página continua sendo a estática.
 *
 * Escreve uma variável por cena, já normalizada. A tabela de faixas mora em
 * lib/corretores.ts para que a calibragem seja um lugar só — a alternativa era `clamp()`
 * dentro de `calc()` espalhado por trinta seletores do CSS.
 */
export function Narrativa({ children }: { children: ReactNode }) {
	const trilho = useRef<HTMLDivElement>(null)

	useEffect(() => {
		const alvo = trilho.current
		if (!alvo) return
		// quem pede menos movimento nao recebe o modo cinematografico, e nao so uma versao
		// mais lenta dele: o conteudo ja esta todo visivel sem ele
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

		alvo.dataset.narrativa = 'ligada'
		let ativo = false
		let quadro = 0

		const escreve = () => {
			const r = alvo.getBoundingClientRect()
			const curso = r.height - window.innerHeight
			const progresso = curso <= 0 ? 0 : Math.min(1, Math.max(0, -r.top / curso))
			alvo.style.setProperty('--progresso', progresso.toFixed(4))
			for (const [nome, faixa] of Object.entries(FAIXAS)) {
				alvo.style.setProperty(`--p-${nome}`, fatia(faixa, progresso).toFixed(4))
			}
			if (ativo) quadro = requestAnimationFrame(escreve)
		}

		// so mede enquanto o trilho esta na tela: rAF permanente gasta bateria a pagina inteira
		const observador = new IntersectionObserver(([entrada]) => {
			ativo = entrada.isIntersecting
			alvo.dataset.ativo = String(ativo)
			if (ativo) quadro = requestAnimationFrame(escreve)
			else cancelAnimationFrame(quadro)
		})
		observador.observe(alvo)

		return () => {
			observador.disconnect()
			cancelAnimationFrame(quadro)
			delete alvo.dataset.narrativa
			delete alvo.dataset.ativo
		}
	}, [])

	return (
		<div className="trilho" data-trilho="narrativa" ref={trilho}>
			<div className="palco">{children}</div>
		</div>
	)
}
