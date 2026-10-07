'use client'

import { motion, useSpring } from 'motion/react'
import { type PointerEvent, type ReactNode, useEffect, useState } from 'react'
import { useMovimento } from '@/lib/useMovimento'

const MOLA = { stiffness: 260, damping: 20, mass: 0.6 }

/**
 * O botão vem um pouco atrás do ponteiro quando ele passa por cima, e volta de mola quando sai.
 * Só com mouse (`hover: hover` e `pointer: fine`) e com movimento: no toque não há "passar por
 * cima", e o deslocamento fica de fora com movimento reduzido.
 */
export function Magnetico({ children, forca = 0.28 }: { children: ReactNode; forca?: number }) {
	const movimento = useMovimento()
	const [mouse, setMouse] = useState(false)
	const x = useSpring(0, MOLA)
	const y = useSpring(0, MOLA)
	useEffect(() => {
		const mq = window.matchMedia('(hover: hover) and (pointer: fine)')
		const aplicar = () => setMouse(mq.matches)
		aplicar()
		mq.addEventListener('change', aplicar)
		return () => mq.removeEventListener('change', aplicar)
	}, [])
	const ativo = movimento && mouse

	const mover = (e: PointerEvent<HTMLSpanElement>) => {
		const caixa = e.currentTarget.getBoundingClientRect()
		x.set((e.clientX - (caixa.left + caixa.width / 2)) * forca)
		y.set((e.clientY - (caixa.top + caixa.height / 2)) * forca)
	}
	const soltar = () => {
		x.set(0)
		y.set(0)
	}

	return (
		<motion.span
			className="mv-magnetico"
			style={ativo ? { x, y } : undefined}
			onPointerMove={ativo ? mover : undefined}
			onPointerLeave={ativo ? soltar : undefined}
		>
			{children}
		</motion.span>
	)
}
