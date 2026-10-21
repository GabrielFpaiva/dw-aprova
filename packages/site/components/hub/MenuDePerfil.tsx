'use client'

import { ChevronDown, LogOut, type LucideIcon, UserRound } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { Avatar } from './Avatar'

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
 * Os itens do papel de quem está logado, lidos quando o menu abre: `GET /equipe/me` por `import()`
 * tardio, pelo mesmo motivo do "Sair" (o cliente da API carrega o SDK do Supabase). Assim o item
 * aparece em toda tela do papel — inclusive a A01, que não passa pelo `ExigePapel` — sem cada tela
 * repassar a lista. Guardado no módulo: a segunda abertura não busca de novo. Falhou, sem itens.
 */
let itensDoPapel: Promise<ItemDoMenuDePerfil[]> | null = null
function carregarItensDoPapel(): Promise<ItemDoMenuDePerfil[]> {
	itensDoPapel ??= Promise.all([
		import('@/lib/hub/api'),
		import('./menuDoPerfil'),
		import('@/lib/hub/perfil'),
	])
		.then(([{ chamarApi }, { itensDoMenuDePerfil }, { comPapelVigente }]) =>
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
	naGaveta = false,
}: {
	iniciais: string
	perfilHref?: string
	perfilRotulo?: string
	/** Dispensa a leitura do papel — a story da cjkut passa a lista direto. */
	itens?: readonly ItemDoMenuDePerfil[]
	/** Só para a story da cjkut: o menu já aberto. */
	abertoDeInicio?: boolean
	/**
	 * A navbar está em gaveta (`data-gaveta`): o "Sair" sai do submenu e vira um botão direto, à vista na
	 * gaveta, que sai num toque. Os outros itens ficam no submenu.
	 */
	naGaveta?: boolean
}) {
	const [aberto, setAberto] = useState(abertoDeInicio)
	const [doPapel, setDoPapel] = useState<readonly ItemDoMenuDePerfil[]>([])
	const lista = itens ?? doPapel

	useEffect(() => {
		if (!aberto || itens) return
		let cancelado = false
		void carregarItensDoPapel().then(lidos => !cancelado && setDoPapel(lidos))
		return () => {
			cancelado = true
		}
	}, [aberto, itens])
	const [saindo, setSaindo] = useState(false)
	const container = useRef<HTMLDivElement>(null)
	const gatilho = useRef<HTMLButtonElement>(null)
	const idDoMenu = useId()

	useEffect(() => {
		if (!aberto) return

		function aoTeclar(evento: KeyboardEvent) {
			if (evento.key !== 'Escape') return
			setAberto(false)
			gatilho.current?.focus()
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
	}, [aberto])

	// o ref fecha a brecha entre o toque e o render que mostra "Saindo…"
	const saidaIniciada = useRef(false)
	async function aoSair() {
		if (saidaIniciada.current) return
		saidaIniciada.current = true
		setSaindo(true)
		const { sair } = await import('@/lib/auth/sair')
		await sair()
	}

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
					<ChevronDown size={16} />
				</button>

				{aberto ? (
					<div className="dwhub-perfil-menu" id={idDoMenu}>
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
						{naGaveta ? null : <BotaoSair saindo={saindo} aoSair={aoSair} />}
					</div>
				) : null}
			</div>
			{naGaveta ? <BotaoSair className="dwhub-perfil-sair-direto" saindo={saindo} aoSair={aoSair} /> : null}
		</>
	)
}
