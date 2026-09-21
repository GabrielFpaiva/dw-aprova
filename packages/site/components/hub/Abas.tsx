import type { ReactNode } from 'react'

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
}

/** Linha de abas com C · Aba (f89ylV): sublinhado navy de 3px na ativa. */
export function Abas({ abas, ativa, aoTrocar, children }: AbasProps) {
	return (
		<div className="dwhub-abas">
			<div className="dwhub-abas-lista" role="tablist" data-slot="abas">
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
