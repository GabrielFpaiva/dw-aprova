'use client'

import {
	BriefcaseBusiness,
	ChevronDown,
	LayoutDashboard,
	LogOut,
	type LucideIcon,
	UserRound,
} from 'lucide-react'
import Link from 'next/link'
import { useContext, useEffect, useId, useRef, useState } from 'react'
import { trocarDeModo } from '@/lib/hub/modo'
import { type Perfil, PerfilDoHubContext } from '@/lib/hub/perfil'
import { Avatar } from './Avatar'
import { itensDoMenuDePerfil } from './menuDoPerfil'

/**
 * O menu do avatar, no canto direito da `C · Navbar`.
 *
 * Por que ele existe: o pen desenha o controle de perfil (nó `IZKCa`) como avatar + seta, e
 * mais nada — não há menu desenhado, e a palavra "Sair" não aparece em nenhum texto do
 * `dw-hub.pen`. O código seguia o desenho ao pé da letra, então a seta prometia um menu que
 * nunca abria: nas 12 telas do administrador o controle era um `<button>` sem `onClick`, e nas
 * do correspondente um `<a>` para a C06. Com isso, quem tinha tela própria não tinha como
 * encerrar a sessão — só limpando o `localStorage` na mão. Este componente é o mínimo que
 * fecha esse buraco; quando o menu entrar no pen, é aqui que a aparência se ajusta.
 *
 * ## Sem `role="menu"`, de propósito
 *
 * `role="menu"` promete navegação por setas, nome acessível e devolução de foco — a semântica
 * de menu de aplicação. Nada disso está implementado aqui, e um `role` que mente é pior para
 * quem usa leitor de tela do que a semântica nativa: o leitor entraria em modo aplicação e
 * Cima/Baixo deixariam de fazer o que fazem no resto da página. Então os itens seguem sendo um
 * `<a>` e um `<button>` comuns, alcançáveis por Tab. O que o menu faz além do nativo é
 * devolver o foco ao avatar quando fecha — sem isso, fechar com Esc jogaria o foco no `<body>`
 * e o próximo Tab recomeçaria do topo do documento.
 *
 * ## Por que o `import()` dentro do clique
 *
 * `lib/auth` carrega o `@supabase/supabase-js`. Um import estático aqui colocaria o SDK inteiro
 * no grafo de toda tela do Hub e de toda story do catálogo (que hoje não tocam em auth e
 * rodam sem as variáveis do Supabase, inclusive no `storybook:build` da régua de fidelidade).
 * O import tardio mantém esse peso fora até alguém clicar em "Sair". Pelo mesmo motivo ele vai
 * direto em `lib/auth/sair` em vez do barril `lib/auth`: o barril arrastaria login, MFA e
 * recuperação de senha junto.
 */
/** Um destino do menu do avatar, acima do "Sair" — o "Pedidos do titular" (G · Menu do perfil, cjkut). */
export interface ItemDoMenuDePerfil {
	rotulo: string
	href: string
	icone: LucideIcon
}

/**
 * Os itens do papel, quando a navbar não sabe o papel (fora do layout do Hub, que lê o perfil): lidos
 * quando o menu abre, `GET /equipe/me` por `import()` tardio, pelo mesmo motivo do "Sair" (o cliente da
 * API carrega o SDK do Supabase). Dentro do layout, o papel chega pela `Navbar` e os itens saem dele na
 * hora. Guardado no módulo: a segunda abertura não busca de novo. Falhou, sem itens, e o próximo toque
 * tenta de novo.
 */
let itensDoPapel: Promise<ItemDoMenuDePerfil[]> | null = null
function carregarItensDoPapel(): Promise<ItemDoMenuDePerfil[]> {
	itensDoPapel ??= Promise.all([import('@/lib/hub/api'), import('@/lib/hub/perfil')])
		.then(([{ chamarApi }, { comPapelVigente }]) =>
			// `comPapelVigente`: a API de antes da 0048 ainda diz `DONO` (task 59).
			chamarApi<Parameters<typeof comPapelVigente>[0]>('/equipe/me').then(perfil =>
				itensDoMenuDePerfil(comPapelVigente(perfil).papel),
			),
		)
		.catch(() => {
			itensDoPapel = null
			return []
		})
	return itensDoPapel
}

/**
 * A saída que roda uma vez só, por mais toques que cheguem antes do render que mostra "Saindo…": o
 * `saindo` do `BotaoSair` só fecha a porta depois desse render, e dois toques no mesmo tick passariam os dois.
 */
export function saidaUnica(aoComecar: () => void, sair: () => Promise<void>): () => Promise<void> {
	let iniciada = false
	return async () => {
		if (iniciada) return
		iniciada = true
		aoComecar()
		await sair()
	}
}

/**
 * O "Sair", o do menu do avatar e o direto da gaveta. Em andamento ele fica `aria-disabled` + `aria-busy`,
 * e não `disabled`: o `disabled` nativo tira o botão da ordem do Tab e do foco, e o foco cairia no `body`
 * no meio da saída. O toque que chega com a saída em andamento não faz nada (o `signOut` não roda duas vezes).
 */
export function BotaoSair({
	saindo,
	aoSair,
	className,
}: {
	saindo: boolean
	aoSair: () => void
	className?: string
}) {
	return (
		<button
			type="button"
			className={
				className ? `dwhub-perfil-item dwhub-perfil-sair ${className}` : 'dwhub-perfil-item dwhub-perfil-sair'
			}
			aria-disabled={saindo || undefined}
			aria-busy={saindo || undefined}
			onClick={() => {
				if (!saindo) aoSair()
			}}
		>
			<LogOut size={17} />
			{saindo ? 'Saindo…' : 'Sair'}
		</button>
	)
}

/**
 * A troca de modo da gerente (task 118, passo 3), pelo perfil do layout: fora do modo, "Atender como corretor"; no modo,
 * "Voltar ao modo gerente", que é também o sinal de que ela está nele. A API de antes não manda os campos: nenhum item.
 */
function ItemDoModo({ perfil }: { perfil: Perfil | null | undefined }) {
	if (!perfil) return null
	const noModo = perfil.noModoCorretor === true
	if (!noModo && perfil.podeAtuarComoCorretor !== true) return null
	const Icone = noModo ? LayoutDashboard : BriefcaseBusiness
	return (
		<button type="button" className="dwhub-perfil-item" onClick={() => trocarDeModo(!noModo)}>
			<Icone size={17} />
			{noModo ? 'Voltar ao modo gerente' : 'Atender como corretor'}
		</button>
	)
}

export function MenuDePerfil({
	iniciais,
	perfilHref,
	perfilRotulo = 'Meu perfil',
	itens,
	abertoDeInicio = false,
	papel,
	naGaveta = false,
}: {
	iniciais: string
	perfilHref?: string
	perfilRotulo?: string
	/** Dispensa a leitura do papel — a story da cjkut passa a lista direto. */
	itens?: readonly ItemDoMenuDePerfil[]
	/** Só para a story da cjkut: o menu já aberto. */
	abertoDeInicio?: boolean
	/** O papel de quem está logado, do perfil do layout: os itens saem dele, sem ler `GET /equipe/me`. */
	papel?: Perfil['papel']
	/** A navbar está em gaveta (`data-gaveta`), onde o "Sair" do submenu dá lugar ao direto. */
	naGaveta?: boolean
}) {
	const [aberto, setAberto] = useState(abertoDeInicio)
	// o toque que chegou com a lista vazia na gaveta: abre o menu quando os itens chegarem
	const [pedido, setPedido] = useState(false)
	const [doPapel, setDoPapel] = useState<readonly ItemDoMenuDePerfil[]>([])
	const lista = itens ?? (papel ? itensDoMenuDePerfil(papel) : doPapel)
	const perfilDoHub = useContext(PerfilDoHubContext)?.perfil
	const comModo = perfilDoHub?.noModoCorretor === true || perfilDoHub?.podeAtuarComoCorretor === true
	const vazio = lista.length === 0 && !perfilHref && !comModo
	/*
	 * Na gaveta, o submenu sem item seria só o "Sair", que lá é o direto: não há menu. O avatar não se diz
	 * aberto (review da frente A, P2-A2); o toque busca os itens e abre o menu quando eles chegam.
	 */
	const semMenu = naGaveta && vazio
	const expandido = aberto && !semMenu

	useEffect(() => {
		if (!(aberto || pedido) || itens || papel) return
		let cancelado = false
		void carregarItensDoPapel().then(lidos => {
			if (cancelado) return
			setDoPapel(lidos)
			if (!pedido) return
			setPedido(false)
			if (lidos.length > 0) setAberto(true)
		})
		return () => {
			cancelado = true
		}
	}, [aberto, pedido, itens, papel])
	const [saindo, setSaindo] = useState(false)
	const container = useRef<HTMLDivElement>(null)
	const gatilho = useRef<HTMLButtonElement>(null)
	const idDoMenu = useId()

	useEffect(() => {
		if (!aberto) return

		function aoTeclar(evento: KeyboardEvent) {
			if (evento.key !== 'Escape') return
			setAberto(false)
			// sem menu à vista (na gaveta, sem item), o Esc é da gaveta, que leva o foco ao botão dela
			if (expandido) gatilho.current?.focus()
		}
		// `pointerdown`, e não `click`: fecha antes de o alvo de fora receber o próprio clique,
		// e cobre apertar aqui e soltar lá fora. O `contains` é que garante que um item do
		// próprio menu nunca se feche por este caminho.
		function aoApontarFora(evento: PointerEvent) {
			if (!container.current?.contains(evento.target as Node)) setAberto(false)
		}

		document.addEventListener('keydown', aoTeclar)
		document.addEventListener('pointerdown', aoApontarFora)
		return () => {
			document.removeEventListener('keydown', aoTeclar)
			document.removeEventListener('pointerdown', aoApontarFora)
		}
	}, [aberto, expandido])

	const [aoSair] = useState(() =>
		saidaUnica(
			() => setSaindo(true),
			() => import('@/lib/auth/sair').then(({ sair }) => sair()),
		),
	)

	/*
	 * Os dois "Sair" ficam montados, e o CSS mostra um pelo `data-gaveta` da navbar: na gaveta, o direto, que
	 * sai num toque, e no desktop, o do submenu. Montados conforme a gaveta, o React desmontava o que tinha o
	 * foco quando a barra entrava ou saía dela sozinha, e o foco caía no `body`; escondido pelo CSS, a `Navbar`
	 * o leva ao botão da gaveta ou ao menu (review da #233). Pelo mesmo motivo o submenu aberto segue montado
	 * quando a barra vira gaveta sem item: sai `data-vazio`, e o CSS não desenha a caixa vazia.
	 */
	return (
		<>
			<div className="dwhub-perfil-container" ref={container}>
				<button
					type="button"
					className="dwhub-perfil"
					data-slot="perfil"
					aria-label="Perfil"
					aria-haspopup="true"
					aria-expanded={expandido}
					aria-controls={expandido ? idDoMenu : undefined}
					onClick={() => {
						if (semMenu) {
							setAberto(false)
							setPedido(true)
						} else setAberto(a => !a)
					}}
					ref={gatilho}
				>
					<Avatar iniciais={iniciais} />
					<ChevronDown size={16} />
				</button>

				{aberto ? (
					<div className="dwhub-perfil-menu" id={idDoMenu} data-vazio={vazio || undefined}>
						{lista.map(({ rotulo, href, icone: Icone }) => (
							<Link key={href} className="dwhub-perfil-item" href={href}>
								<Icone size={17} />
								{rotulo}
							</Link>
						))}
						{perfilHref ? (
							<Link className="dwhub-perfil-item" href={perfilHref}>
								<UserRound size={17} />
								{perfilRotulo}
							</Link>
						) : null}
						<ItemDoModo perfil={perfilDoHub} />
						<BotaoSair saindo={saindo} aoSair={aoSair} />
					</div>
				) : null}
			</div>
			<BotaoSair className="dwhub-perfil-sair-direto" saindo={saindo} aoSair={aoSair} />
		</>
	)
}
