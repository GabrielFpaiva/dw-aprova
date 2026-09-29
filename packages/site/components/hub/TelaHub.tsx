'use client'

import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { BarraDeAtividade } from './BarraDeAtividade'
import { Navbar, type NavbarProps } from './Navbar'
import './catalogo.css'

/**
 * O quadro de toda tela do Hub: fundo, padding 24, gap 20 e a navbar no topo. A navbar fica parada;
 * só o corpo entra (fade e um deslize curto), tanto ao trocar de tela quanto do esqueleto para o dado.
 */
export function TelaHub({ navbar, children }: { navbar: NavbarProps; children: ReactNode }) {
	return (
		<div className="dwhub-tela">
			<BarraDeAtividade />
			<Navbar {...navbar} />
			<motion.div
				className="dwhub-tela-corpo"
				initial={{ opacity: 0, y: 8 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.8 }}
			>
				{children}
			</motion.div>
		</div>
	)
}
