'use client'

import { motion } from 'motion/react'
import { usePathname } from 'next/navigation'
import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from 'react'
import { BarraDeAtividade } from './BarraDeAtividade'
import { Navbar, type NavbarProps } from './Navbar'
import './catalogo.css'

/** A entrada do corpo: um fade e um deslize curto. */
const ENTRADA = {
	initial: { opacity: 0, y: 8 },
	animate: { opacity: 1, y: 0 },
	transition: { type: 'spring', stiffness: 380, damping: 34, mass: 0.8 },
} as const

/**
 * Onde a tela põe a navbar, quando há um `QuadroDoHub` acima dela. `undefined` é "a tela não disse";
 * `null` é "sem navbar" (o `EstadoSemPerfil`, antes de saber o papel).
 */
const QuadroContext = createContext<((navbar: NavbarProps | null) => void) | null>(null)

/**
 * O quadro das telas do Hub, uma vez só no layout `(protegido)`: fundo, padding, a barra do topo, a
 * navbar e o corpo. Antes cada tela desenhava o próprio quadro, e a do esqueleto (`EstadoDaTela`) era
 * outra árvore que a do dado: quando a leitura chegava, a navbar e o corpo remontavam, e o corpo
 * entrava de novo a partir do vazio (anexo B, item 59). Agora a tela só diz qual navbar quer
 * (`TelaHub`), e do esqueleto ao dado troca só o conteúdo do corpo, sem remontar nada.
 *
 * No F5 o quadro monta debaixo da splash (`coberto`), para a leitura da tela correr junto com ela.
 *
 * O corpo entra (fade e deslize) ao trocar de tela, que é trocar de rota. A navbar também renasce na
 * troca de rota: o menu do avatar aberto não fica aberto na tela seguinte.
 */
export function QuadroDoHub({ children, coberto = false }: { children: ReactNode; coberto?: boolean }) {
	const [navbar, setNavbar] = useState<NavbarProps | null>(null)
	const rota = usePathname()
	return (
		<QuadroContext.Provider value={setNavbar}>
			{/* coberto pela splash, a tela já monta e lê, mas não recebe foco nem clique */}
			<div className="dwhub-tela" inert={coberto || undefined}>
				<BarraDeAtividade />
				{navbar ? (
					<Navbar key={`navbar ${rota}`} {...navbar} />
				) : (
					// antes do papel, o lugar da navbar: o corpo não pula quando ela chega
					<span className="dwhub-osso dwhub-esqueleto-navbar" aria-hidden="true" />
				)}
				<motion.div key={`corpo ${rota}`} className="dwhub-tela-corpo" {...ENTRADA}>
					{children}
				</motion.div>
			</div>
		</QuadroContext.Provider>
	)
}

/** Se há um `QuadroDoHub` acima: dentro dele, a tela não desenha o próprio quadro. */
export function useNoQuadro(): boolean {
	return useContext(QuadroContext) !== null
}

/**
 * Põe a navbar no quadro a cada render da tela. O `setState` do quadro não re-renderiza a tela (o
 * valor do contexto é o setter, estável), então não há laço; e o `useLayoutEffect` troca a navbar
 * antes da pintura, sem um quadro com a navbar velha.
 */
export function useNavbarNoQuadro(navbar: NavbarProps | null): void {
	const registrar = useContext(QuadroContext)
	useLayoutEffect(() => {
		registrar?.(navbar)
	})
}

/**
 * A lista que relê com o dado anterior à vista (`manterAoTrocar`, na troca de aba ou de busca)
 * esmaece até o novo chegar: sem sinal, a aba nova mostrava a lista da aba antiga como se fosse a
 * dela (anexo B, item 60). A tela conectada envolve a tela com o `recarregando` da leitura.
 */
const RecarregandoContext = createContext(false)

export function EsmaeceAoRecarregar({
	recarregando,
	children,
}: {
	recarregando: boolean
	children: ReactNode
}) {
	return <RecarregandoContext.Provider value={recarregando}>{children}</RecarregandoContext.Provider>
}

/**
 * O quadro de toda tela do Hub: fundo, padding 24, gap 20 e a navbar no topo. Dentro do
 * `QuadroDoHub` (o layout do Hub), só entrega a navbar ao quadro e desenha o conteúdo do corpo; fora
 * dele (stories, testes), desenha o quadro inteiro, com o corpo entrando (fade e um deslize curto).
 */
export function TelaHub({ navbar, children }: { navbar: NavbarProps; children: ReactNode }) {
	const noQuadro = useNoQuadro()
	useNavbarNoQuadro(navbar)
	const recarregando = useContext(RecarregandoContext)
	const conteudo = (
		<div className="dwhub-tela-conteudo" data-recarregando={recarregando || undefined}>
			{children}
		</div>
	)
	if (noQuadro) return conteudo
	return (
		<div className="dwhub-tela">
			<BarraDeAtividade />
			<Navbar {...navbar} />
			<motion.div className="dwhub-tela-corpo" {...ENTRADA}>
				{conteudo}
			</motion.div>
		</div>
	)
}
