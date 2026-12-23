import type { ReactNode } from 'react'

export interface CabecalhoProps {
	titulo: string
	subtitulo?: string
	/** O título recebe o foco pelo código, quando some o botão que o tinha. */
	tituloFocavel?: boolean
	/** O que fica à direita: filtro de período, botões… */
	children?: ReactNode
}

/** Cabeçalho de página (A01 · Cabeçalho, ocl2j). */
export function Cabecalho({ titulo, subtitulo, tituloFocavel, children }: CabecalhoProps) {
	return (
		<header className="dwhub-cabecalho">
			<div className="dwhub-cabecalho-copy">
				<h1 tabIndex={tituloFocavel ? -1 : undefined}>{titulo}</h1>
				{subtitulo ? <p>{subtitulo}</p> : null}
			</div>
			{children}
		</header>
	)
}
