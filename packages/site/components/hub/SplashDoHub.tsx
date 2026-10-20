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
				initial={{ opacity: 0, y: 10, scale: 0.96 }}
				animate={{ opacity: 1, y: 0, scale: 1 }}
				exit={{ opacity: 0, y: -6, scale: 1.02 }}
				transition={{ type: 'spring', stiffness: 260, damping: 24 }}
			>
				<motion.span
					className="dwhub-splash-simbolo"
					animate={{ scale: [1, 1.06, 1] }}
					transition={{ duration: 1.6, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
				>
					<Image src="/brand/selo.png" alt="" width={52} height={52} />
				</motion.span>
				<span className="dwhub-splash-nome">DW HUB</span>
			</motion.div>
			<span className="dwhub-splash-trilho" aria-hidden="true">
				<span className="dwhub-splash-barra" />
			</span>
			<span className="dwhub-sr">Carregando o Hub…</span>
		</motion.div>
	)
}
