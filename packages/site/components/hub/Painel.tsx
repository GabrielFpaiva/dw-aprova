import Link from 'next/link'
import type { ReactNode, Ref } from 'react'

export interface PainelProps {
	titulo: string
	subtitulo?: string
	/**
	 * Com `href`, um link; sem ele, um botão — a B05 alterna a lista no mesmo lugar (`aoClicar`).
	 * `desabilitada` é para o destino que ainda não existe: o controle aparece desligado, com a
	 * `dica` no `title`, em vez de apontar para uma rota que responde 404.
	 */
	acao?:
		| { rotulo: string; href: string; aoClicar?: never; desabilitada?: never }
		| { rotulo: string; aoClicar?: () => void; href?: never; desabilitada?: never }
		| { rotulo: string; desabilitada: true; dica: string; href?: never; aoClicar?: never }
	/** Painel que ocupa a altura que sobra da coluna (fill_container no pen). */
	preencher?: boolean
	/** Contorno de destaque: a solicitação aberta do A06 usa $warn no lugar de $border-soft. */
	destaque?: 'warn'
	/** Cabeçalho com padding vertical 14 em vez de 16 (A08 · Documentos). */
	compacto?: boolean
	/**
	 * O título como destino de foco (`tabIndex={-1}`): quem tira da tela o botão que tinha o foco o devolve aqui,
	 * e não ao body (B16, 106.4).
	 */
	refDoTitulo?: Ref<HTMLHeadingElement>
	children: ReactNode
}

/** Cartão com cabeçalho e divisória entre linhas (A01 · Precisa da sua decisão, SKyvM). */
export function Painel({
	titulo,
	subtitulo,
	acao,
	preencher,
	destaque,
	compacto,
	refDoTitulo,
	children,
}: PainelProps) {
	return (
		<section
			className="dwhub-painel"
			aria-label={titulo}
			data-preencher={preencher || undefined}
			data-destaque={destaque}
		>
			<header className="dwhub-painel-cabecalho" data-compacto={compacto || undefined}>
				<div className="dwhub-painel-copy">
					<h2 ref={refDoTitulo} tabIndex={refDoTitulo ? -1 : undefined}>
						{titulo}
					</h2>
					{subtitulo ? <p>{subtitulo}</p> : null}
				</div>
				{acao?.desabilitada ? (
					<button
						type="button"
						className="dwhub-painel-acao"
						data-slot="painel-acao"
						disabled
						title={acao.dica}
					>
						{acao.rotulo}
					</button>
				) : acao?.href ? (
					<Link className="dwhub-painel-acao" href={acao.href}>
						{acao.rotulo}
					</Link>
				) : acao ? (
					<button type="button" className="dwhub-painel-acao" data-slot="painel-acao" onClick={acao.aoClicar}>
						{acao.rotulo}
					</button>
				) : null}
			</header>
			<div className="dwhub-painel-corpo">{children}</div>
		</section>
	)
}
