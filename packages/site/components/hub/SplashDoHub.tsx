'use client'

import { motion } from 'motion/react'
import Image from 'next/image'

/** Quanto a splash ainda precisa ficar para cumprir o mínimo, em ms. */
export function esperaDaSplash(inicio: number, agora: number, minimo: number): number {
	return Math.max(0, minimo - (agora - inicio))
}

/**
 * A entrada do Hub: cobre a tela enquanto o guard confere a sessão e o perfil chega. Só aparece
 * na primeira carga (ou num F5); a navegação entre telas não recarrega o layout.
 */
export function SplashDoHub() {
	return (
		<motion.div
			className="dwhub-splash"
			role="status"
			aria-live="polite"
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0, transition: { duration: 0.35, ease: 'easeOut' } }}
		>
			<motion.div
				className="dwhub-splash-marca"
				aria-hidden="true"
				initial={{ opacity: 0, scale: 0.55, rotate: -18 }}
				animate={{ opacity: 1, scale: 1, rotate: 0 }}
				exit={{ opacity: 0, scale: 1.18, transition: { duration: 0.3, ease: 'easeIn' } }}
				transition={{ type: 'spring', stiffness: 220, damping: 16 }}
			>
				<span className="dwhub-splash-onda" />
				<span className="dwhub-splash-onda" data-segunda />
				<span className="dwhub-splash-orbita" />
				<span className="dwhub-splash-simbolo">
					<Image src="/brand/selo.png" alt="" width={112} height={112} priority />
					<span className="dwhub-splash-brilho" />
				</span>
			</motion.div>
			<span className="dwhub-sr">Carregando o Hub…</span>
		</motion.div>
	)
}
