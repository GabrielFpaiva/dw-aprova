import type { ReactNode } from 'react'

export interface PainelProps {
	titulo: string
	subtitulo?: string
	acao?: { rotulo: string; href: string }
	children: ReactNode
}

/** Cartão com cabeçalho e divisória entre linhas (A01 · Precisa da sua decisão, SKyvM). */
export function Painel({ titulo, subtitulo, acao, children }: PainelProps) {
	return (
		<section className="dwhub-painel" aria-label={titulo}>
			<header className="dwhub-painel-cabecalho">
				<div className="dwhub-painel-copy">
					<h2>{titulo}</h2>
					{subtitulo ? <p>{subtitulo}</p> : null}
				</div>
				{acao ? (
					<a className="dwhub-painel-acao" href={acao.href}>
						{acao.rotulo}
					</a>
				) : null}
			</header>
			<div className="dwhub-painel-corpo">{children}</div>
		</section>
	)
}
