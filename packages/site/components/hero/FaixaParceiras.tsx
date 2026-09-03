'use client'

import { useCallback, useEffect, useState } from 'react'
import { INTERVALO_PARCEIRA, PARCEIRAS } from '@/lib/conteudo'
import { useIntervalo } from '@/lib/useMovimento'

const SAIDA = 460 // casado com a transição do CSS: trocar antes disso faz o elemento saltar

/**
 * Uma vaga centralizada na base, com as marcas entrando e saindo em laço.
 *
 * Com uma parceira só a logo fica parada — o laço liga sozinho a partir da segunda,
 * então não há vaga vazia denunciando que a lista é curta.
 */
export function FaixaParceiras() {
	const [indice, setIndice] = useState(0)
	const [estado, setEstado] = useState<'parado' | 'saindo' | 'entrando'>('parado')
	const gira = PARCEIRAS.length > 1

	const trocar = useCallback(() => setEstado('saindo'), [])
	useIntervalo(trocar, INTERVALO_PARCEIRA, gira)

	useEffect(() => {
		if (estado !== 'saindo') return
		const id = window.setTimeout(() => {
			setIndice(i => (i + 1) % PARCEIRAS.length)
			setEstado('entrando')
		}, SAIDA)
		return () => window.clearTimeout(id)
	}, [estado])

	useEffect(() => {
		if (estado !== 'entrando') return
		// dois quadros: sem isso o navegador agrupa a troca com a mudança de classe
		// e a animação de entrada simplesmente não dispara
		const id = requestAnimationFrame(() => requestAnimationFrame(() => setEstado('parado')))
		return () => cancelAnimationFrame(id)
	}, [estado])

	const parceira = PARCEIRAS[indice]

	return (
		<div className="parceiras">
			<p className="mb-[0.9rem] text-legenda font-bold uppercase tracking-[0.11em] text-[#8fa1b9]">
				Construtoras parceiras
			</p>
			<div className="logo-parceira" data-estado={estado === 'parado' ? undefined : estado}>
				{/* next/image exigiria configurar domínio para logo local sem ganho aqui */}
				{/* eslint-disable-next-line @next/next/no-img-element */}
				<img src={parceira.logo} alt={parceira.nome} width={76} height={76} />
			</div>
		</div>
	)
}
