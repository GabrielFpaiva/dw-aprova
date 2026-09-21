import type { CSSProperties, ReactNode } from 'react'

/** Duas colunas de um detalhe: a esquerda ocupa o resto, a lateral tem a largura do nó (A04, A06). */
export function Colunas({
	lateral,
	larguraLateral = 400,
	children,
}: {
	lateral: ReactNode
	larguraLateral?: number
	children: ReactNode
}) {
	return (
		<div className="dwhub-colunas" style={{ '--coluna-lateral': `${larguraLateral}px` } as CSSProperties}>
			<div className="dwhub-coluna">{children}</div>
			<div className="dwhub-coluna" data-lateral>
				{lateral}
			</div>
		</div>
	)
}
