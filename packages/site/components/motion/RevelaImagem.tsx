'use client'

import { motion, useScroll, useTransform } from 'motion/react'
import Image from 'next/image'
import { type ReactNode, useRef } from 'react'
import { useMovimento } from '@/lib/useMovimento'
import { useRevelar } from './useRevelar'

/**
 * Foto que entra subindo por um recorte (`clip-path` de baixo para cima, com a foto saindo de um
 * leve zoom) e depois anda mais devagar que a página dentro da própria caixa.
 *
 * A caixa é o recorte e não se move: o que anda é o trilho por dentro, 20% mais alto que ela,
 * medido pela rolagem da própria caixa (`useScroll` com `target`). Assim o deslocamento nunca
 * mostra a borda da foto. Recorte e zoom são CSS (`styles/movimento.css`), só debaixo da
 * `html.js-motion`; com movimento reduzido o trilho fica parado.
 *
 * `children` vai por cima da foto e dentro do recorte (o véu de uma seção de foto, por exemplo).
 */
export function RevelaImagem({
	src,
	alt,
	sizes,
	className,
	preload = false,
	children,
}: {
	src: string
	alt: string
	sizes: string
	className?: string
	preload?: boolean
	children?: ReactNode
}) {
	const caixa = useRef<HTMLDivElement>(null)
	const movimento = useMovimento()
	useRevelar(caixa)
	const { scrollYProgress } = useScroll({ target: caixa, offset: ['start end', 'end start'] })
	const y = useTransform(scrollYProgress, [0, 1], ['-8%', '8%'])

	return (
		<div ref={caixa} className={className ? `mv-imagem ${className}` : 'mv-imagem'} data-mv="imagem">
			<motion.div className="mv-imagem-trilho" style={{ y: movimento ? y : 0 }}>
				<Image className="mv-imagem-foto" src={src} alt={alt} fill sizes={sizes} preload={preload} />
			</motion.div>
			{children}
		</div>
	)
}
