import Link from 'next/link'
import type { ReactNode } from 'react'

export interface PainelProps {
	titulo: string
	subtitulo?: string
	/** Com `aoClicar`, a ação é um botão no lugar do link — a B05 alterna a lista no mesmo lugar. */
	acao?: { rotulo: string; href: string; aoClicar?: () => void }
	/** Painel que ocupa a altura que sobra da coluna (fill_container no pen). */
	preencher?: boolean
	/** Contorno de destaque: a solicitação aberta do A06 usa $warn no lugar de $border-soft. */
	destaque?: 'warn'
	/** Cabeçalho com padding vertical 14 em vez de 16 (A08 · Documentos). */
	compacto?: boolean
	children: ReactNode
}

/** Cartão com cabeçalho e divisória entre linhas (A01 · Precisa da sua decisão, SKyvM). */
export function Painel({ titulo, subtitulo, acao, preencher, destaque, compacto, children }: PainelProps) {
	return (
		<section
			className="dwhub-painel"
			aria-label={titulo}
			data-preencher={preencher || undefined}
			data-destaque={destaque}
		>
			<header className="dwhub-painel-cabecalho" data-compacto={compacto || undefined}>
				<div className="dwhub-painel-copy">
					<h2>{titulo}</h2>
					{subtitulo ? <p>{subtitulo}</p> : null}
				</div>
				{acao?.aoClicar ? (
					<button type="button" className="dwhub-painel-acao" onClick={acao.aoClicar}>
						{acao.rotulo}
					</button>
				) : acao ? (
					<Link className="dwhub-painel-acao" href={acao.href}>
						{acao.rotulo}
					</Link>
				) : null}
			</header>
			<div className="dwhub-painel-corpo">{children}</div>
		</section>
	)
}
