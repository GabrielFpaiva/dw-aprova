'use client'

import {
	CalendarClock,
	CircleDollarSign,
	House,
	LayoutGrid,
	type LucideIcon,
	Menu,
	MousePointerClick,
	Search,
	Settings,
	Users,
	UsersRound,
	Wallet,
	X,
} from 'lucide-react'
import { motion, useReducedMotionConfig } from 'motion/react'
import Image from 'next/image'
import Link from 'next/link'
import {
	type CSSProperties,
	type PointerEvent,
	useCallback,
	useContext,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from 'react'
import { LARGURA_DA_GAVETA, type MedidaDaNavbar, navbarEmGaveta } from '@/lib/hub/gavetaDaNavbar'
import { TRANSICAO_DO_SUBLINHADO } from '@/lib/hub/movimento'
import { PerfilDoHubContext } from '@/lib/hub/perfil'
import { AreasDoPapel } from './areasDoPapel'
import { BotaoFlutuante } from './BotaoFlutuante'
import { BuscaGlobal, type BuscaGlobalProps } from './BuscaGlobal'
import { SeloDaDistribuicaoConectada } from './corretor/conectadas/SeloDaDistribuicaoConectada'
import { type ItemDoMenuDePerfil, MenuDePerfil } from './MenuDePerfil'
import { Sino, SinoConectado } from './SinoDeNotificacoes'

/** As áreas do menu do Hub, na ordem do C · Navbar (b001Qn). */
export type AreaHub =
	| 'visao-geral'
	| 'leads'
	| 'clientes'
	| 'financiamentos'
	| 'disponibilidade'
	| 'equipe'
	| 'imoveis'
	| 'financeiro'

/** O ícone só aparece na gaveta (06/11): a barra de 1440 do pen não tem ícone nos itens. */
const MENU: { area: AreaHub; rotulo: string; href: string; icone: LucideIcon }[] = [
	{ area: 'visao-geral', rotulo: 'Visão geral', href: '/dwhub', icone: LayoutGrid },
	{ area: 'leads', rotulo: 'Leads', href: '/dwhub/leads', icone: MousePointerClick },
	{ area: 'clientes', rotulo: 'Clientes', href: '/dwhub/clientes', icone: Users },
	{
		area: 'financiamentos',
		rotulo: 'Financiamentos',
		href: '/dwhub/financiamentos',
		icone: CircleDollarSign,
	},
	{
		area: 'disponibilidade',
		rotulo: 'Disponibilidade',
		href: '/dwhub/disponibilidade',
		icone: CalendarClock,
	},
	{ area: 'equipe', rotulo: 'Equipe', href: '/dwhub/equipe', icone: UsersRound },
	{ area: 'imoveis', rotulo: 'Imóveis', href: '/dwhub/imoveis', icone: House },
	{ area: 'financeiro', rotulo: 'Financeiro', href: '/dwhub/financeiro', icone: Wallet },
]

/** Quanto o dedo arrasta a alça para cima até a gaveta fechar. */
const ARRASTE_QUE_FECHA = 80

/** O menu do administrador, o desenho original do C · Navbar: sem Equipe, que ele abria por fora. */
const AREAS_DO_ADMIN: AreaHub[] = ['visao-geral', 'leads', 'clientes', 'financiamentos', 'imoveis']

/**
 * O Gerente vê, não opera o dia a dia (spec do Hub sem admin, "Telas › Gerente"): Visão geral · Leads ·
 * Clientes · Financiamentos · Equipe · Imóveis (D01; Leads desde a task 53, a fila da imobiliária só
 * leitura; Financiamentos desde a task 78, os processos de todos, só leitura). Auditoria, configurações e
 * pedidos do titular ficam no menu do perfil.
 */
export const AREAS_DO_GERENTE: AreaHub[] = [
	'visao-geral',
	'leads',
	'clientes',
	'financiamentos',
	'equipe',
	'imoveis',
]

/**
 * O correspondente só vê a própria fila: Visão geral, Clientes e Financiamentos (C01–C07), mais a
 * Disponibilidade (C06), que entrou no menu na reunião de 29/09 (noite, task 55). O atalho no menu
 * do avatar continua.
 */
export const AREAS_DO_CORRESPONDENTE: AreaHub[] = [
	'visao-geral',
	'clientes',
	'financiamentos',
	'disponibilidade',
]

/**
 * O corretor vê tudo menos Financiamentos — o pen desliga esse item nas treze telas dele
 * (`Lv10o: { enabled: false }`). Quem conduz o processo na Caixa é o correspondente. Negociações
 * também não: a lista era do admin (A05) e saiu com ele (fase 2E); o corretor chega à negociação
 * pelo cliente, e as telas dela (B07, B08) destacam Clientes.
 */
export const AREAS_DO_CORRETOR: AreaHub[] = ['visao-geral', 'leads', 'clientes', 'imoveis']

/**
 * O financeiro (task 69) opera só o módulo dele: a fila de quem registra o pós-conformidade, que é
 * também a raiz do Hub para ele. Sem carteira, negociação, estoque nem busca (a API não o atende).
 */
export const AREAS_DO_FINANCEIRO: AreaHub[] = ['financeiro']

export interface NavbarProps {
	/** Área em destaque no menu. Telas fora do menu (Equipe, Auditoria) não destacam nenhuma. */
	ativa?: AreaHub
	/** As áreas que o papel alcança; sem elas, as do `AreasDoPapel` ou, fora dele, as do administrador. */
	areas?: AreaHub[]
	iniciais: string
	/**
	 * Um destino a mais no menu do avatar, acima do "Sair". O correspondente chega à
	 * disponibilidade (C06) por aqui. Os outros itens saem do papel de quem está logado; fora do layout, sem
	 * papel e sem este destino, o menu tem só o "Sair".
	 */
	perfilHref?: string
	/** O texto desse item. O padrão serve a qualquer papel; o correspondente sobrescreve. */
	perfilRotulo?: string
	/** Só para a story do menu aberto (cjkut): os itens e o menu já aberto. */
	menuDoPerfil?: { itens: readonly ItemDoMenuDePerfil[]; aberto: boolean }
	/**
	 * O botão verde da direita muda por tela ("Nova ação", "Novo cliente"…). Sem ele, a tela não
	 * oferece ação a quem só lê — o Gerente vê, não opera.
	 */
	acao?: AcaoDaNavbar
	/**
	 * A busca global (G01). Sem isto, a do papel de quem está logado (o perfil do layout do Hub); fora
	 * do layout (as stories das telas) não há papel, e a navbar sai sem a busca. A story da navbar passa
	 * a sua, com resposta fixa.
	 */
	buscaGlobal?: Omit<BuscaGlobalProps, 'aoEscolher'>
	/**
	 * O sino da central (G02, task 23) com contagem fixa, para as stories. Sem isto, o sino lê a contagem
	 * pelo papel de quem está logado; fora do layout, sem papel, não aparece, como a busca.
	 */
	notificacoes?: { naoLidas: number }
}

/** O rótulo do notch: o tipo de usuário de quem está logado. */
const ROTULO_DO_PAPEL = {
	GERENTE: 'Gerente',
	CORRETOR: 'Corretor',
	CORRESPONDENTE: 'Correspondente',
	FINANCEIRO: 'Financeiro',
} as const

/**
 * Com botão, ele age ou está desligado de propósito: nunca mudo (spec 2026-09-25, decisão 3). `iconeNoCelular` é o único
 * ícone do botão flutuante até 900 px: o `Plus` de quem cria; sem ele, vai o `icone`, que já diz a ação.
 */
export type AcaoDaNavbar = { rotulo: string; icone: LucideIcon; iconeNoCelular?: LucideIcon } & (
	| { aoClicar: () => void; desabilitado?: never; dica?: never }
	| { desabilitado: true; dica?: string; aoClicar?: never }
)

/**
 * C · Navbar (b001Qn). À direita, a busca global (G01, `BuscaGlobal`), que acha no recorte do papel de
 * quem busca, e o sino da central de notificações (G02, task 23), que voltou com a tela: saiu na #134
 * porque uma bolinha sempre acesa não dizia nada, e agora acende só com não lidas.
 *
 * Abaixo de 900 px, ou quando a barra inteira não cabe (task 47: a do Gerente a 1024), o menu fica atrás
 * do botão de gaveta (`data-gaveta`), e a gaveta aberta sobe de baixo, com a alça que fecha arrastando e a
 * conta no rodapé (avatar, nome, papel, sino e Sair). Na barra fechada ficam a lupa, que abre a busca por
 * cima da barra, e o sino. A ação verde da tela vira o botão flutuante do canto (06/11). O pen não desenha essa
 * versão (o `qzOpN` ficou com a gaveta antiga, fora da régua); a 1440 a barra é a do b001Qn.
 */
export function Navbar({
	ativa,
	areas,
	iniciais,
	perfilHref,
	perfilRotulo,
	menuDoPerfil,
	acao,
	buscaGlobal,
	notificacoes,
}: NavbarProps) {
	const doPapel = useContext(AreasDoPapel)
	const perfil = useContext(PerfilDoHubContext)?.perfil
	const papel = perfil?.papel
	// o financeiro não busca: a busca da API não abre para ele, e a tela dele é só a fila (task 69)
	const busca = buscaGlobal ?? (papel && papel !== 'FINANCEIRO' ? { papel } : null)
	const menu = MENU.filter(item => (areas ?? doPapel ?? AREAS_DO_ADMIN).includes(item.area))
	const [gavetaAberta, setGavetaAberta] = useState(false)
	const [buscaAberta, setBuscaAberta] = useState(false)
	// Com o movimento reduzido, o fundo do item ativo pula para a área nova, sem `layoutId`: o
	// `reducedMotion="user"` não alcança o `layoutId` que passa de uma navbar para a outra (ela
	// renasce a cada tela), e o fundo deslizava assim mesmo.
	const reduzido = useReducedMotionConfig()
	const idDaGaveta = useId()

	const barra = useRef<HTMLElement>(null)
	const botaoDaGaveta = useRef<HTMLButtonElement>(null)
	const lupa = useRef<HTMLButtonElement>(null)
	const arraste = useRef<number | null>(null)
	// a lupa só volta a aparecer depois que a busca fecha: o foco vai a ela no efeito, não no clique
	const focoNaLupa = useRef(false)

	// A gaveta vale abaixo de 900 px e também quando a barra inteira não cabe (task 47): ver `navbarEmGaveta`.
	const [emGaveta, setEmGaveta] = useState(false)
	// a última medida da barra fechada, e quanto da janela não é dela: a conta da gaveta aberta parte daqui
	const ultimaMedida = useRef<{ medida: MedidaDaNavbar; folga: number } | null>(null)
	const medir = useCallback(() => {
		const nav = barra.current
		if (!nav) return
		// Tirar o `data-gaveta` para medir reinicia a animação da folha aberta: ela piscava a cada render no
		// celular (06/11). No estreito a resposta já é gaveta; aberta, a conta usa a última medida da barra fechada.
		if (window.matchMedia(`(max-width: ${LARGURA_DA_GAVETA}px)`).matches) return setEmGaveta(true)
		// sem medida da barra fechada (abriu no estreito e a janela alargou), mede uma vez, e a animação recomeça uma vez
		const ultima = ultimaMedida.current
		if (ultima && nav.hasAttribute('data-gaveta-aberta'))
			return setEmGaveta(navbarEmGaveta({ ...ultima.medida, disponivel: window.innerWidth - ultima.folga }))
		// mede a barra inteira: sem a gaveta por um instante, na mesma volta, antes da pintura
		const tinha = nav.hasAttribute('data-gaveta')
		if (tinha) nav.removeAttribute('data-gaveta')
		const busca = nav.querySelector<HTMLElement>(':scope > .dwhub-navbar-acoes > .dwhub-busca-global')
		const medida = {
			estreita: false,
			conteudo: nav.scrollWidth,
			busca: busca ? busca.getBoundingClientRect().width : null,
			disponivel: nav.clientWidth,
		}
		if (tinha) nav.setAttribute('data-gaveta', '')
		ultimaMedida.current = { medida, folga: window.innerWidth - medida.disponivel }
		setEmGaveta(navbarEmGaveta(medida))
	}, [])
	// a cada render (a ação da tela chega depois, sem a barra mudar de tamanho) e a cada largura nova
	useLayoutEffect(() => medir())
	useLayoutEffect(() => {
		const nav = barra.current
		if (!nav || typeof ResizeObserver === 'undefined') return
		const observador = new ResizeObserver(() => medir())
		observador.observe(nav)
		// a gaveta aberta tem largura fixa: o observador não vê a janela alargar, e ela sairia só ao fechar
		window.addEventListener('resize', medir)
		return () => {
			observador.disconnect()
			window.removeEventListener('resize', medir)
		}
	}, [medir])
	// fora da gaveta, ela não fica "aberta" para quando a barra voltar a apertar
	if (!emGaveta && gavetaAberta) setGavetaAberta(false)
	if (!emGaveta && buscaAberta) setBuscaAberta(false)
	/**
	 * A barra que entra ou sai da gaveta sozinha (a janela mudou de largura) esconde o que tinha o foco: o
	 * menu e as ações, ou o botão da gaveta. O foco de teclado não cai no `body`: vai ao botão, ou ao item
	 * da tela no menu (review da #233). O sino fica à vista nas duas barras, e o foco nele fica.
	 */
	useLayoutEffect(() => {
		const nav = barra.current
		const foco = document.activeElement
		if (!nav || !(foco instanceof HTMLElement) || !nav.contains(foco)) return
		if (foco.getClientRects().length > 0) return
		const destino = emGaveta
			? botaoDaGaveta.current
			: (nav.querySelector<HTMLElement>('.dwhub-item-menu[aria-current="page"]') ??
				nav.querySelector<HTMLElement>('.dwhub-item-menu'))
		destino?.focus()
	}, [emGaveta])

	useEffect(() => {
		if (!gavetaAberta) return
		const aoTeclar = (evento: KeyboardEvent) => {
			// o Esc que a busca usou (fechar a lista, limpar o campo) não fecha a gaveta
			if (evento.key !== 'Escape' || evento.defaultPrevented) return
			const foco = document.activeElement
			// O Esc de um diálogo aberto por cima é dele; com o menu do perfil aberto, o primeiro Esc
			// fecha só o menu (o `MenuDePerfil` devolve o foco ao avatar) e o segundo, a gaveta.
			if (foco?.closest('[aria-modal="true"]')) return
			if (barra.current?.querySelector('.dwhub-perfil[aria-expanded="true"]')) return
			setGavetaAberta(false)
			// O menu e as ações somem com a gaveta: o foco que estava neles voltaria ao `body`.
			if (foco && barra.current?.contains(foco)) botaoDaGaveta.current?.focus()
		}
		document.addEventListener('keydown', aoTeclar)
		return () => document.removeEventListener('keydown', aoTeclar)
	}, [gavetaAberta])

	function fecharBusca() {
		focoNaLupa.current = true
		setBuscaAberta(false)
	}

	// A busca aberta pela lupa: o campo recebe o foco; o Esc que a busca não usou a fecha e volta à lupa.
	useEffect(() => {
		if (!buscaAberta) return
		barra.current?.querySelector<HTMLInputElement>('.dwhub-busca-global input')?.focus()
		const aoTeclar = (evento: KeyboardEvent) => {
			if (evento.key !== 'Escape' || evento.defaultPrevented) return
			focoNaLupa.current = true
			setBuscaAberta(false)
		}
		document.addEventListener('keydown', aoTeclar)
		return () => document.removeEventListener('keydown', aoTeclar)
	}, [buscaAberta])

	useEffect(() => {
		if (buscaAberta || !focoNaLupa.current) return
		focoNaLupa.current = false
		lupa.current?.focus()
	}, [buscaAberta])

	/**
	 * A gaveta aberta é uma folha sobre a tela: o resto da tela fica `inert` até ela fechar, e o Tab não sai para o
	 * que o fundo cobre. O que fecha sem teclado (o fundo, a alça) leva o foco de dentro dela ao botão, como o Esc.
	 */
	useEffect(() => {
		const nav = barra.current
		if (!gavetaAberta || !nav?.parentElement) return
		const cobertos = [...nav.parentElement.children].filter(
			(e): e is HTMLElement =>
				e instanceof HTMLElement &&
				e !== nav &&
				!e.classList.contains('dwhub-navbar-fundo') &&
				!e.classList.contains('dwhub-navbar-lugar'),
		)
		for (const e of cobertos) e.inert = true
		return () => {
			for (const e of cobertos) e.inert = false
		}
	}, [gavetaAberta])

	const fecharGaveta = () => {
		setGavetaAberta(false)
		const foco = document.activeElement
		if (foco && barra.current?.contains(foco)) botaoDaGaveta.current?.focus()
	}

	// A alça, no pé da folha: arrastar para cima leva a gaveta junto; soltar depois de `ARRASTE_QUE_FECHA` a fecha.
	const deslocar = (y: number) => {
		if (barra.current) barra.current.style.transform = y < 0 ? `translateY(${y}px)` : ''
	}
	const alca = {
		onPointerDown: (evento: PointerEvent<HTMLDivElement>) => {
			arraste.current = evento.clientY
			evento.currentTarget.setPointerCapture(evento.pointerId)
		},
		onPointerMove: (evento: PointerEvent<HTMLDivElement>) => {
			if (arraste.current !== null) deslocar(evento.clientY - arraste.current)
		},
		onPointerUp: (evento: PointerEvent<HTMLDivElement>) => {
			if (arraste.current === null) return
			const arrastou = evento.clientY - arraste.current
			arraste.current = null
			deslocar(0)
			if (-arrastou >= ARRASTE_QUE_FECHA) fecharGaveta()
		},
		onPointerCancel: () => {
			arraste.current = null
			deslocar(0)
		},
	}

	return (
		<>
			{gavetaAberta ? (
				<>
					{/* a gaveta aberta sai do fluxo: o lugar segura a altura da barra, e o fundo fecha num toque */}
					<div className="dwhub-navbar-lugar" data-com-notch={papel ? true : undefined} />
					<div className="dwhub-navbar-fundo" aria-hidden="true" onClick={fecharGaveta} />
				</>
			) : null}
			<nav
				ref={barra}
				className="dwhub-navbar"
				data-slot="navbar"
				aria-label="Hub"
				data-gaveta={emGaveta || undefined}
				data-gaveta-aberta={gavetaAberta || undefined}
				data-busca-aberta={buscaAberta || undefined}
				data-com-notch={papel ? true : undefined}
			>
				<div className="dwhub-navbar-alca" aria-hidden="true" {...alca} />
				{papel ? (
					<div className="dwhub-navbar-notch" data-slot="notch">
						{ROTULO_DO_PAPEL[papel]}
					</div>
				) : null}
				<Link className="dwhub-navbar-marca" href="/dwhub">
					<span className="dwhub-navbar-simbolo">
						<Image src="/brand/selo.png" alt="" width={34} height={34} />
					</span>
					DW HUB
				</Link>
				<button
					ref={botaoDaGaveta}
					type="button"
					className="dwhub-navbar-gaveta"
					aria-label={gavetaAberta ? 'Fechar menu' : 'Abrir menu'}
					aria-expanded={gavetaAberta}
					aria-controls={`${idDaGaveta}-menu ${idDaGaveta}-acoes`}
					onClick={() => {
						// a folha abre no lugar da barra, presa ao ☰: ver `.dwhub-navbar[data-gaveta-aberta]`
						const nav = barra.current
						if (nav && !gavetaAberta) {
							const r = nav.getBoundingClientRect()
							// a barra meio rolada para fora: a folha começa no topo da janela, não acima dele
							nav.style.setProperty('--gaveta-topo', `${Math.max(r.top, 0)}px`)
							nav.style.setProperty('--gaveta-direita', `${window.innerWidth - r.right}px`)
							nav.style.setProperty('--gaveta-largura', `${r.width}px`)
						}
						setGavetaAberta(aberta => !aberta)
					}}
				>
					{gavetaAberta ? <X size={20} /> : <Menu size={20} />}
				</button>
				<div className="dwhub-navbar-menu" id={`${idDaGaveta}-menu`}>
					{menu.map((item, i) => (
						<Link
							key={item.area}
							className="dwhub-item-menu"
							href={item.href}
							style={{ '--i': i } as CSSProperties}
							aria-current={item.area === ativa ? 'page' : undefined}
							onClick={() => setGavetaAberta(false)}
						>
							{item.area === ativa ? (
								// O fundo do item ativo desliza de uma área para a outra ao trocar de tela.
								<motion.span
									className="dwhub-item-menu-fundo"
									layoutId={reduzido ? undefined : 'dwhub-item-menu-ativo'}
									transition={TRANSICAO_DO_SUBLINHADO}
								/>
							) : null}
							<item.icone className="dwhub-item-menu-icone" size={20} aria-hidden="true" />
							<span className="dwhub-item-menu-rotulo">{item.rotulo}</span>
						</Link>
					))}
				</div>
				<div className="dwhub-navbar-espaco" />
				<div className="dwhub-navbar-acoes" id={`${idDaGaveta}-acoes`}>
					{busca ? (
						<button
							ref={lupa}
							type="button"
							className="dwhub-navbar-lupa"
							aria-label="Buscar"
							aria-expanded={buscaAberta}
							onClick={() => setBuscaAberta(true)}
						>
							<Search size={20} />
						</button>
					) : null}
					{busca ? (
						<BuscaGlobal
							{...busca}
							aoEscolher={() => {
								setGavetaAberta(false)
								setBuscaAberta(false)
							}}
						/>
					) : null}
					{busca ? (
						<button
							type="button"
							className="dwhub-navbar-busca-fechar"
							aria-label="Fechar busca"
							onClick={fecharBusca}
						>
							<X size={20} />
						</button>
					) : null}
					{papel === 'CORRETOR' && perfil && !perfil.noModoCorretor ? (
						// a distribuição automática (21/12): o selo fixo de quem recebe leads, ao lado do sino
						<SeloDaDistribuicaoConectada id={perfil.id} />
					) : null}
					{notificacoes ? (
						<Sino naoLidas={notificacoes.naoLidas} aoAbrir={() => setGavetaAberta(false)} />
					) : papel ? (
						<SinoConectado papel={papel} aoAbrir={() => setGavetaAberta(false)} />
					) : null}
					{papel === 'GERENTE' ? (
						// as Configurações (G05) da gerente, ao lado do sino; saíram do menu do avatar (task 124)
						<Link
							className="dwhub-navbar-configuracoes"
							data-slot="configuracoes"
							aria-label="Configurações"
							href="/dwhub/regras"
							// some da barra fechada: o foco vai ao botão da gaveta, como no toque no fundo
							onClick={fecharGaveta}
						>
							<Settings size={20} />
						</Link>
					) : null}
					<MenuDePerfil
						iniciais={iniciais}
						perfilHref={perfilHref}
						perfilRotulo={perfilRotulo}
						itens={menuDoPerfil?.itens}
						abertoDeInicio={menuDoPerfil?.aberto}
						papel={papel}
						naGaveta={emGaveta}
					/>
					{perfil ? (
						<div className="dwhub-navbar-conta">
							<span className="dwhub-navbar-conta-nome">{perfil.nome}</span>
							<span className="dwhub-navbar-conta-papel">{ROTULO_DO_PAPEL[perfil.papel]}</span>
						</div>
					) : null}
				</div>
			</nav>
			{/* a ação da tela não mora na barra: é o botão flutuante do canto (task 124) */}
			{acao ? <BotaoFlutuante acao={acao} /> : null}
		</>
	)
}
