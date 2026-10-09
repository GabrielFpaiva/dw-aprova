import type { ReactNode } from 'react'
import { Barra } from '@/components/hero/Barra'

/**
 * Só para as stories da régua: a barra por cima da primeira seção, como a página põe e como o pen
 * desenha (a barra é o último filho do quadro, sem fundo, sobre a capa).
 */
export function ComBarra({ tom = 'claro', children }: { tom?: 'claro' | 'escuro'; children: ReactNode }) {
	return (
		<>
			<div className="lp-barra">
				<Barra tom={tom} />
			</div>
			{children}
		</>
	)
}
