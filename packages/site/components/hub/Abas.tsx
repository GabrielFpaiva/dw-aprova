import type { ReactNode } from 'react'
import { espaco } from '@/lib/hub/escala'

export interface Aba {
	id: string
	rotulo: string
	/** O número ao lado do rótulo ("Todos  34"). */
	contagem?: number
}

export interface AbasProps {
	abas: Aba[]
	ativa: string
	aoTrocar?: (id: string) => void
	/** O que fica à direita da linha de abas (busca, filtro). */
	children?: ReactNode
	/** Espaço entre abas: 26 no pen, 16 quando são muitas (A07). */
	gap?: 16 | 26
}

/** Linha de abas com C · Aba (f89ylV): sublinhado navy de 3px na ativa. */
export function Abas({ abas, ativa, aoTrocar, children, gap = 26 }: AbasProps) {
	return (
		<div className="dwhub-abas" style={{ gap: espaco(gap) }}>
			<div className="dwhub-abas-lista" role="tablist" data-slot="abas" style={{ gap: espaco(gap) }}>
				{abas.map(aba => (
					<button
						key={aba.id}
						type="button"
						role="tab"
						className="dwhub-aba"
						aria-selected={aba.id === ativa}
						onClick={() => aoTrocar?.(aba.id)}
					>
						{aba.rotulo}
						{aba.contagem === undefined ? null : `  ${aba.contagem}`}
					</button>
				))}
			</div>
			<div className="dwhub-navbar-espaco" />
			{children}
		</div>
	)
}
