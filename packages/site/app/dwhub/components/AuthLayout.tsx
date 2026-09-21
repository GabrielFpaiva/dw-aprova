import { Building2 } from 'lucide-react'
import type { ReactNode } from 'react'
import './auth-layout.css'

/**
 * Lateral navy + area de formulario compartilhadas pelas 5 telas de autenticacao do
 * Hub (task 4 — docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md).
 * Cores, tipografia e medidas exatas vem de
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md (secoes 1 e 3).
 *
 * Fonte: `--fonte` (Nunito Sans) e definida em app/layout.tsx raiz via className no
 * <html>, e /dwhub aninha sob esse layout (nao tem <html>/<body> proprios — ver
 * app/dwhub/layout.tsx) — a variavel chega normalmente ate aqui pela cascata do CSS.
 * Ainda assim ela e referenciada explicitamente em auth-layout.css, com um fallback
 * literal para 'Nunito Sans', para o componente nao depender silenciosamente de onde
 * ele e montado.
 *
 * Responsividade: o design (Penpot) so tem frames fixos 1440x900, sem nenhum breakpoint
 * desenhado — decisao de implementacao, documentada em auth-layout.css. Escolha: abaixo
 * de 960px a lateral deixa de ser uma coluna de altura cheia e vira um bloco compacto no
 * topo (marca + mensagem + rodape empilhados), com o formulario abaixo ocupando a
 * largura toda; abaixo de 560px o rodape da lateral some e o padding do formulario cai
 * para caber em tela de celular. A marca ("DW HUB") fica sempre visivel.
 */

interface AuthLayoutProps {
	/** Titulo da mensagem central da lateral — cada tela sobrescreve (ver secao 4 do doc visual). */
	tituloLateral: string
	/** Subtitulo da mensagem central da lateral — cada tela sobrescreve. */
	subtituloLateral: string
	/** Conteudo da area de formulario, a direita (Copy da tela + campos + botao + rodape). */
	children: ReactNode
}

export function AuthLayout({ tituloLateral, subtituloLateral, children }: AuthLayoutProps) {
	return (
		<div className="dwhub-auth-layout">
			<aside className="dwhub-auth-lateral">
				<div className="dwhub-auth-marca">
					<span className="dwhub-auth-marca-icone">
						<Building2 size={20} />
					</span>
					<span>DW HUB</span>
				</div>

				<div className="dwhub-auth-mensagem">
					<h1>{tituloLateral}</h1>
					<p>{subtituloLateral}</p>
				</div>

				<p className="dwhub-auth-rodape">DW Aprova · uso restrito à equipe autorizada</p>
			</aside>

			<main className="dwhub-auth-formulario">{children}</main>
		</div>
	)
}
