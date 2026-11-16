'use client'

import { ChevronDown, LogOut, type LucideIcon, X } from 'lucide-react'
import Link from 'next/link'
import { type PointerEvent, useContext, useEffect, useId, useRef, useState } from 'react'
import { type Perfil, PerfilDoHubContext } from '@/lib/hub/perfil'
import { papelLegivel } from '@/lib/papeis'
import { Avatar } from './Avatar'
import { arrasteFechaAFolha, itensDoMenuDePerfil, MEU_PERFIL } from './menuDoPerfil'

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
 *
 * ## O desenho da task 124
 *
 * Cabeçalho de quem é (avatar, nome e papel, do perfil do layout), o "Meu perfil" em destaque, e, separado, o grupo
 * "Imobiliária" com os destinos do papel; o "Sair" fecha a lista. No desktop é a caixa flutuante; com a navbar em
 * gaveta (celular), uma folha que sobe de baixo com todos os itens à vista, que fecha pelo X, pelo arrasto da alça
 * para baixo ou pelo toque no fundo. O modo corretor da gerente saiu daqui: ver `AvisoDoModoCorretor`.
 */
/** Um destino do grupo "Imobiliária" do menu do avatar — o "Pedidos do titular" (G · Menu do perfil, cjkut). */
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
	/** Um destino a mais, abaixo do "Meu perfil": a "Minha disponibilidade" do correspondente (C06). */
	perfilHref?: string
	perfilRotulo?: string
	/** O grupo "Imobiliária" já pronto, sem ler o papel — a story da cjkut passa a lista direto. */
	itens?: readonly ItemDoMenuDePerfil[]
	/** Só para a story da cjkut: o menu já aberto. */
	abertoDeInicio?: boolean
	/** O papel de quem está logado, do perfil do layout: os itens saem dele, sem ler `GET /equipe/me`. */
	papel?: Perfil['papel']
	/** A navbar está em gaveta (`data-gaveta`): o menu é a folha que sobe de baixo. */
	naGaveta?: boolean
}) {
	const [aberto, setAberto] = useState(abertoDeInicio)
	const [doPapel, setDoPapel] = useState<readonly ItemDoMenuDePerfil[]>([])
	const lista = itens ?? (papel ? itensDoMenuDePerfil(papel) : doPapel)
	const perfilDoHub = useContext(PerfilDoHubContext)?.perfil

	useEffect(() => {
		if (!aberto || itens || papel) return
		let cancelado = false
		void carregarItensDoPapel().then(lidos => {
			if (!cancelado) setDoPapel(lidos)
		})
		return () => {
			cancelado = true
		}
	}, [aberto, itens, papel])
	const [saindo, setSaindo] = useState(false)
	const container = useRef<HTMLDivElement>(null)
	const gatilho = useRef<HTMLButtonElement>(null)
	const folha = useRef<HTMLDivElement>(null)
	const inicioDoArraste = useRef<number | null>(null)
	const idDoMenu = useId()

	function fechar() {
		setAberto(false)
		gatilho.current?.focus()
	}

	useEffect(() => {
		if (!aberto) return

		function aoTeclar(evento: KeyboardEvent) {
			if (evento.key !== 'Escape') return
			setAberto(false)
			gatilho.current?.focus()
		}
		// `pointerdown`, e não `click`: fecha antes de o alvo de fora receber o próprio clique,
		// e cobre apertar aqui e soltar lá fora. O `contains` é que garante que um item do
		// próprio menu nunca se feche por este caminho. Na gaveta, o fundo da folha está dentro: ele fecha no clique.
		function aoApontarFora(evento: globalThis.PointerEvent) {
			if (!container.current?.contains(evento.target as Node)) setAberto(false)
		}

		document.addEventListener('keydown', aoTeclar)
		document.addEventListener('pointerdown', aoApontarFora)
		return () => {
			document.removeEventListener('keydown', aoTeclar)
			document.removeEventListener('pointerdown', aoApontarFora)
		}
	}, [aberto])

	const [aoSair] = useState(() =>
		saidaUnica(
			() => setSaindo(true),
			() => import('@/lib/auth/sair').then(({ sair }) => sair()),
		),
	)

	// A alça da folha: arrastar para baixo leva a folha junto; soltar depois de `arrasteFechaAFolha` a fecha.
	const deslocar = (y: number) => {
		if (folha.current) folha.current.style.transform = y > 0 ? `translateY(${y}px)` : ''
	}
	const alca = {
		onPointerDown: (evento: PointerEvent<HTMLDivElement>) => {
			inicioDoArraste.current = evento.clientY
			evento.currentTarget.setPointerCapture(evento.pointerId)
		},
		onPointerMove: (evento: PointerEvent<HTMLDivElement>) => {
			if (inicioDoArraste.current !== null) deslocar(evento.clientY - inicioDoArraste.current)
		},
		onPointerUp: (evento: PointerEvent<HTMLDivElement>) => {
			if (inicioDoArraste.current === null) return
			const arrastou = evento.clientY - inicioDoArraste.current
			inicioDoArraste.current = null
			deslocar(0)
			if (arrasteFechaAFolha(arrastou)) fechar()
		},
		onPointerCancel: () => {
			inicioDoArraste.current = null
			deslocar(0)
		},
	}

	const botaoFechar = naGaveta ? (
		<button type="button" className="dwhub-perfil-fechar" aria-label="Fechar o menu" onClick={fechar}>
			<X size={20} />
		</button>
	) : null

	/*
	 * Os dois "Sair" ficam montados, e o CSS mostra o direto só na gaveta fechada do menu: montados conforme a gaveta,
	 * o React desmontava o que tinha o foco quando a barra entrava ou saía dela sozinha, e o foco caía no `body`;
	 * escondido pelo CSS, a `Navbar` o leva ao botão da gaveta ou ao menu (review da #233).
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
					aria-expanded={aberto}
					aria-controls={aberto ? idDoMenu : undefined}
					onClick={() => setAberto(a => !a)}
					ref={gatilho}
				>
					<Avatar iniciais={iniciais} />
					{/* a pista de que o avatar abre algo, também na gaveta, onde o papel já vem ao lado (task 124) */}
					<ChevronDown size={16} />
				</button>

				{aberto ? (
					<>
						{naGaveta ? <div className="dwhub-perfil-fundo" aria-hidden="true" onClick={fechar} /> : null}
						<div className="dwhub-perfil-menu" id={idDoMenu} data-folha={naGaveta || undefined} ref={folha}>
							{naGaveta ? <div className="dwhub-perfil-alca" aria-hidden="true" {...alca} /> : null}
							{perfilDoHub ? (
								<div className="dwhub-perfil-menu-cabecalho">
									<Avatar iniciais={iniciais} tamanho={36} />
									<div className="dwhub-perfil-menu-quem">
										<strong>{perfilDoHub.nome}</strong>
										<span>{papelLegivel(perfilDoHub.papel)}</span>
									</div>
									{botaoFechar}
								</div>
							) : (
								botaoFechar
							)}
							<Link className="dwhub-perfil-item" data-destaque href={MEU_PERFIL.href}>
								<MEU_PERFIL.icone size={17} />
								{MEU_PERFIL.rotulo}
							</Link>
							{perfilHref ? (
								<Link className="dwhub-perfil-item" href={perfilHref}>
									<MEU_PERFIL.icone size={17} />
									{perfilRotulo}
								</Link>
							) : null}
							{lista.length > 0 ? (
								<>
									<hr className="dwhub-perfil-separador" />
									{/* biome-ignore lint/a11y/useSemanticElements: `fieldset` é de campos de formulário; aqui o grupo é de links */}
									<div className="dwhub-perfil-grupo" role="group" aria-label="Imobiliária">
										<span className="dwhub-perfil-grupo-rotulo" aria-hidden="true">
											Imobiliária
										</span>
										{lista.map(({ rotulo, href, icone: Icone }) => (
											<Link key={href} className="dwhub-perfil-item" href={href}>
												<Icone size={17} />
												{rotulo}
											</Link>
										))}
									</div>
								</>
							) : null}
							<hr className="dwhub-perfil-separador" />
							<BotaoSair saindo={saindo} aoSair={aoSair} />
						</div>
					</>
				) : null}
			</div>
			<BotaoSair className="dwhub-perfil-sair-direto" saindo={saindo} aoSair={aoSair} />
		</>
	)
}
