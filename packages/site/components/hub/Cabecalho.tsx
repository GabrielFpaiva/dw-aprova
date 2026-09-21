import type { ReactNode } from 'react'

export interface CabecalhoProps {
	titulo: string
	subtitulo?: string
	/** O que fica à direita: filtro de período, botões… */
	children?: ReactNode
}

/** Cabeçalho de página (A01 · Cabeçalho, ocl2j). */
export function Cabecalho({ titulo, subtitulo, children }: CabecalhoProps) {
	return (
		<header className="dwhub-cabecalho">
			<div className="dwhub-cabecalho-copy">
				<h1>{titulo}</h1>
				{subtitulo ? <p>{subtitulo}</p> : null}
			</div>
			{children}
		</header>
	)
}
