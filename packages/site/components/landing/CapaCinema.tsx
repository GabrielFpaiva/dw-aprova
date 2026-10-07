'use client'

import { motion } from 'motion/react'
import { type CSSProperties, useRef } from 'react'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { useCapaAoRolar } from '@/components/motion/useCapaAoRolar'
import type { DoisTons as Texto } from '@/lib/home'
import { useMovimento } from '@/lib/useMovimento'

/**
 * A `Capa` das internas com a abertura do hero da home: a foto abre do meio da tela até a tela
 * inteira, o título sobe linha a linha de trás da máscara, e ao rolar a foto vira cartão por
 * baixo da seção seguinte (`useCapaAoRolar`). PROTÓTIPO: só /como-funciona usa, até a aprovação.
 *
 * Mantém as classes da `Capa` (`lp-capa`, `story-hero-media`, `story-hero-copy`): a barra aquece
 * a mesma URL de fundo (`lib/capas.ts`) e a troca de rota anima o mesmo bloco de texto.
 */
export function CapaCinema({
	id,
	rotulo,
	titulo,
	frase,
	foto,
}: {
	id: string
	rotulo: string
	titulo: Texto
	frase: string
	foto: string
}) {
	const movimento = useMovimento()
	const secao = useRef<HTMLElement>(null)
	const rolar = useCapaAoRolar(secao)
	return (
		<section ref={secao} className="lp-capa lp-capa-cinema" aria-labelledby={id}>
			<motion.div className="lp-capa-palco" style={{ y: movimento ? rolar.palcoY : 0 }}>
				<motion.div className="lp-capa-moldura" style={{ clipPath: movimento ? rolar.recorte : 'none' }}>
					<div className="lp-capa-abre mv-abre">
						<motion.div
							className="story-hero-media mv-abre-zoom"
							style={{ backgroundImage: `url(${foto})`, scale: movimento ? rolar.fotoEscala : 1 }}
						/>
						<div className="lp-capa-veu" />
					</div>
				</motion.div>
			</motion.div>
			<motion.div
				className="story-hero-copy lp-capa-texto"
				style={movimento ? { opacity: rolar.textoOpacidade, y: rolar.textoY } : { opacity: 1, y: 0 }}
			>
				<p className="lp-rotulo mv-sobe-carga" style={{ '--mv-atraso': '0.75s' } as CSSProperties}>
					{rotulo}
				</p>
				<RevelaLinhas texto={titulo} como="h1" className="lp-display-interna" id={id} carga atraso={0.85} />
				<p className="lp-capa-frase mv-sobe-carga" style={{ '--mv-atraso': '1.25s' } as CSSProperties}>
					{frase}
				</p>
			</motion.div>
			<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
		</section>
	)
}
