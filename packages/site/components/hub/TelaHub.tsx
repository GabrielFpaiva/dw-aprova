'use client'

import { motion, useReducedMotionConfig } from 'motion/react'
import { usePathname } from 'next/navigation'
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useLayoutEffect,
	useRef,
	useState,
} from 'react'
import { ENTRADA_DO_CORPO, semDeslize } from '@/lib/hub/movimento'
import { AvisoDoModoCorretor } from './AvisoDoModoCorretor'
import { BarraDeAtividade } from './BarraDeAtividade'
import { CobertoContext } from './cobertura'
import { Navbar, type NavbarProps } from './Navbar'
import './catalogo.css'

/**
 * A entrada do corpo: um fade e 8 px de deslize, em 180 ms (`lib/hub/movimento.ts`). Com o movimento
 * reduzido, só o fade: o primeiro quadro na posição do `initial` já seria um pulo de 8 px.
 */
function useEntrada() {
	return useReducedMotionConfig() ? ENTRADA_SEM_DESLIZE : ENTRADA_DO_CORPO
}
const ENTRADA_SEM_DESLIZE = semDeslize(ENTRADA_DO_CORPO)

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
	const rota = usePathname()
	const rotaAgora = useRef(rota)
	rotaAgora.current = rota
	const [registro, setRegistro] = useState<RegistroDaNavbar | null>(null)
	// o setter anota a rota de quem entregou; a tela entrega no layout effect, com a rota nova já lida
	const registrar = useCallback(
		(navbar: NavbarProps | null) => setRegistro({ navbar, rota: rotaAgora.current }),
		[],
	)
	const navbar = navbarDoQuadro(registro, rota)
	const entrada = useEntrada()
	return (
		<QuadroContext.Provider value={registrar}>
			<CobertoContext.Provider value={coberto}>
				{/* coberto pela splash, a tela já monta e lê, mas fica invisível e inerte: não recebe foco,
			    clique nem texto (quem digitasse sob a splash perderia o que digitou) */}
				<div className="dwhub-tela" inert={coberto || undefined} data-coberto={coberto || undefined}>
					<BarraDeAtividade />
					{navbar ? (
						<Navbar key={`navbar ${rota}`} {...navbar} />
					) : (
						// antes do papel, o lugar da navbar: o corpo não pula quando ela chega
						<span className="dwhub-osso dwhub-esqueleto-navbar" aria-hidden="true" />
					)}
					<AvisoDoModoCorretor />
					<motion.div key={`corpo ${rota}`} className="dwhub-tela-corpo" {...entrada}>
						{children}
					</motion.div>
				</div>
			</CobertoContext.Provider>
		</QuadroContext.Provider>
	)
}

interface RegistroDaNavbar {
	navbar: NavbarProps | null
	/** A rota da tela que a entregou. */
	rota: string
}

/**
 * A navbar que o quadro desenha. Na troca de rota, até a tela nova entregar a dela (o `loading.tsx`
 * da rota, o `ExigePapel` a caminho), fica a da tela anterior, sem remontar o lugar, mas com a ação
 * desligada: o botão verde dela faria a ação de uma tela que já saiu.
 */
export function navbarDoQuadro(registro: RegistroDaNavbar | null, rota: string): NavbarProps | null {
	if (!registro?.navbar) return null
	const { navbar } = registro
	if (registro.rota === rota || !navbar.acao) return navbar
	return {
		...navbar,
		acao: {
			rotulo: navbar.acao.rotulo,
			icone: navbar.acao.icone,
			iconeNoCelular: navbar.acao.iconeNoCelular,
			desabilitado: true,
		},
	}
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
	const entrada = useEntrada()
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
			<motion.div className="dwhub-tela-corpo" {...entrada}>
				{conteudo}
			</motion.div>
		</div>
	)
}
