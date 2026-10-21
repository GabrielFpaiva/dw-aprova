import Image from 'next/image'
import type { ReactNode } from 'react'
import './auth-layout.css'

/** Os três papéis do Hub. Não há mascote do Gerente: o aperto de mão (corretor e correspondente fechando) faz as vezes. */
const EQUIPE = [
	{ papel: 'Corretor', src: '/mascotes/corretor.png', largura: 480, altura: 432 },
	{ papel: 'Gerente', src: '/mascotes/gerente.png', largura: 480, altura: 439 },
	{ papel: 'Correspondente', src: '/mascotes/correspondente.png', largura: 480, altura: 424 },
]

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
 * para caber em tela de celular. A marca (o selo e "HUB") fica sempre visivel.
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
						<Image src="/brand/selo.png" alt="" width={36} height={36} />
					</span>
					<span>HUB</span>
				</div>

				<div className="dwhub-auth-mensagem">
					<h1>{tituloLateral}</h1>
					<p>{subtituloLateral}</p>
					<ul className="dwhub-auth-equipe">
						{EQUIPE.map(({ papel, src, largura, altura }) => (
							<li key={papel}>
								<span className="dwhub-auth-equipe-figura">
									<Image src={src} alt="" width={largura} height={altura} sizes="128px" />
								</span>
								<span>{papel}</span>
							</li>
						))}
					</ul>
				</div>

				<p className="dwhub-auth-rodape">DW Aprova · uso restrito à equipe autorizada</p>
			</aside>

			<main className="dwhub-auth-formulario">{children}</main>
		</div>
	)
}
