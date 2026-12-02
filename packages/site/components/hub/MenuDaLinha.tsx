'use client'

import { Ellipsis } from 'lucide-react'
import {
	type KeyboardEvent,
	type Ref,
	type RefObject,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from 'react'
import { teclaNoMenu } from '@/lib/hub/teclasDoSeletor'

export interface ItemDoMenu {
	id: string
	rotulo: string
	/** A ação que encerra (o "Encerrar" da B02, L-3): o item vai em `--danger`. */
	perigo?: boolean
	/** Chamada depois de o menu fechar e de o foco voltar ao ⋯ (`escolherNoMenu`). */
	aoEscolher: () => void
}

export interface MenuDaLinhaProps {
	/** O nome da linha (o lead, o cliente): o ⋯ se chama "Mais ações para <nome>". */
	nome: string
	itens: readonly ItemDoMenu[]
	/**
	 * Onde o foco cai quando o ⋯ sai da página com o foco nele: a releitura de 30 s tirou a linha
	 * (o lead foi enviado ou triado por outra pessoa), ou a tela parou de mostrar o ⋯ dela. O foco estava
	 * num item do menu aberto ou no próprio ⋯ (rolar fecha o menu e devolve o foco ao ⋯). É a região da
	 * lista, com `tabIndex={-1}` (C-14, #280), como o `focoDeRetorno` do `Dialogo`. O ⋯ desmonta com a
	 * linha; sem isto o foco cairia no `body`. Com o foco noutro lugar (o diálogo aberto por um item, um
	 * campo) não é usado: o foco de lá é do diálogo ou da tela.
	 */
	focoDeRetorno?: () => HTMLElement | null
}

interface Focavel {
	focus(opcoes?: FocusOptions): void
}

/**
 * Escolher um item: o menu fecha, o foco volta ao ⋯ e só então a ação corre. A ação costuma abrir um
 * diálogo, que guarda quem tinha o foco para devolvê-lo ao fechar (`useFocoDoDialogo`): com o foco
 * ainda no item, que some com o menu, ele voltaria ao `body`.
 */
export function escolherNoMenu(
	item: ItemDoMenu,
	{ fechar, gatilho }: { fechar: () => void; gatilho: Focavel | null },
): void {
	fechar()
	gatilho?.focus({ preventScroll: true })
	item.aoEscolher()
}

interface AlvoDeEventos {
	addEventListener(tipo: 'scroll' | 'resize', ouvinte: () => void, opcoes?: AddEventListenerOptions): void
	removeEventListener(tipo: 'scroll' | 'resize', ouvinte: () => void, opcoes?: EventListenerOptions): void
}

/**
 * O menu é `position: fixed`, calculado do ⋯ (na abertura e, aberto, a cada vez que o ⋯ anda:
 * `acompanharOGatilho`): rolar (a página ou o painel que rola de lado entre 901 e 1439 px) ou
 * redimensionar o deixaria longe da linha. Fecha. A rolagem vai na
 * captura, porque a de um painel não sobe até a janela. Devolve como parar de ouvir.
 */
export function ouvirOQueFechaOMenu(janela: AlvoDeEventos, fechar: () => void): () => void {
	const naCaptura = { capture: true, passive: true }
	janela.addEventListener('scroll', fechar, naCaptura)
	janela.addEventListener('resize', fechar)
	return () => {
		janela.removeEventListener('scroll', fechar, naCaptura)
		janela.removeEventListener('resize', fechar)
	}
}

/**
 * A janela rolou ou mudou de tamanho com o menu aberto: ele fecha e o foco volta ao ⋯, que continua na
 * linha (e não ao `body`, com o item que sumiu). O `focoDeRetorno` (a região da lista) fica para quando
 * o ⋯ desmonta (`focoAoSairDaLeitura`).
 */
export function fecharPelaJanela(fechamento: {
	fechar: () => void
	gatilho: Focavel | null
	focoDeRetorno?: () => Focavel | null
}): void {
	fechamento.fechar()
	fechamento.gatilho?.focus({ preventScroll: true })
}

/**
 * A linha saiu da leitura com o foco nela: o menu estava aberto (o foco num item) ou já fechado com o foco
 * de volta no ⋯ (rolar fecha o menu e devolve o foco ao ⋯). O ⋯ desmonta com a linha, então o foco vai ao
 * `focoDeRetorno`, sem rolar a página. Com o foco noutro lugar (um diálogo, um campo) não mexe.
 */
export function focoAoSairDaLeitura(
	{ aberto, gatilhoComFoco }: { aberto: boolean; gatilhoComFoco: boolean },
	focoDeRetorno?: () => Focavel | null,
): void {
	if (aberto || gatilhoComFoco) focoDeRetorno?.()?.focus({ preventScroll: true })
}

export interface RetanguloDoGatilho {
	top: number
	bottom: number
	right: number
}

/** O ⋯ andou? Só o que `posicaoDoMenu` usa: `top`, `bottom` e `right`. */
export function gatilhoMudou(anterior: RetanguloDoGatilho, atual: RetanguloDoGatilho): boolean {
	return anterior.top !== atual.top || anterior.bottom !== atual.bottom || anterior.right !== atual.right
}

/**
 * O menu fixo acompanha o ⋯: a releitura da lista põe ou tira uma linha acima e o ⋯ anda sem `scroll` nem
 * `resize`. Um laço de quadros (`requestAnimationFrame`) lê o retângulo do ⋯ e chama `recalcular` só quando
 * ele mudou em relação ao último lido. Devolve como parar (o menu fechou ou o componente desmontou).
 */
export function acompanharOGatilho(
	laco: {
		ler: () => RetanguloDoGatilho | undefined
		recalcular: (atual: RetanguloDoGatilho) => void
		agendar: (passo: () => void) => number
		cancelar: (id: number) => void
	},
	inicial: RetanguloDoGatilho,
): () => void {
	let anterior = inicial
	let parado = false
	let id = 0
	const passo = () => {
		if (parado) return
		const atual = laco.ler()
		if (atual && gatilhoMudou(anterior, atual)) {
			anterior = atual
			laco.recalcular(atual)
		}
		id = laco.agendar(passo)
	}
	id = laco.agendar(passo)
	return () => {
		parado = true
		laco.cancelar(id)
	}
}

export interface PosicaoDoMenu {
	top?: number
	bottom?: number
	right: number
}

/**
 * Onde o menu fixo abre: embaixo do ⋯ e alinhado à direita dele (o ⋯ fecha a linha); para cima quando
 * não cabe embaixo e cabe em cima. O respiro entre o ⋯ e o menu é do CSS (`margin`).
 */
export function posicaoDoMenu(
	gatilho: { top: number; bottom: number; right: number },
	altura: number,
	janela: { largura: number; altura: number },
): PosicaoDoMenu {
	const right = janela.largura - gatilho.right
	if (gatilho.bottom + altura > janela.altura && gatilho.top >= altura) {
		return { bottom: janela.altura - gatilho.top, right }
	}
	return { top: gatilho.bottom, right }
}

export interface ItensDoMenuProps {
	id: string
	/** O id do ⋯: o menu tem o nome dele. */
	rotuladoPor: string
	itens: readonly ItemDoMenu[]
	referencias: RefObject<(HTMLButtonElement | null)[]>
	aoEscolher: (item: ItemDoMenu) => void
	aoTeclar?: (evento: KeyboardEvent<HTMLDivElement>) => void
	posicao?: PosicaoDoMenu | null
	ref?: Ref<HTMLDivElement>
}

/** O menu aberto: `role="menu"` e um `menuitem` por item; as setas andam entre eles, o Tab sai. */
export function ItensDoMenu({
	id,
	rotuladoPor,
	itens,
	referencias,
	aoEscolher,
	aoTeclar,
	posicao,
	ref,
}: ItensDoMenuProps) {
	return (
		<div
			ref={ref}
			id={id}
			role="menu"
			aria-labelledby={rotuladoPor}
			className="dwhub-perfil-menu dwhub-menu-da-linha-lista"
			style={posicao ?? undefined}
			onKeyDown={aoTeclar}
		>
			{itens.map((item, i) => (
				<button
					key={item.id}
					ref={elemento => {
						referencias.current[i] = elemento
					}}
					type="button"
					role="menuitem"
					tabIndex={-1}
					className="dwhub-perfil-item"
					data-slot="menu-da-linha-item"
					data-perigo={item.perigo ? '' : undefined}
					onClick={() => aoEscolher(item)}
				>
					{item.rotulo}
				</button>
			))}
		</div>
	)
}

/**
 * O ⋯ da linha (125-B, D-9): as ações que não são a principal. Botão de menu ("Mais ações para
 * <nome>"); ao abrir, o foco vai ao 1º item; setas, Home e End andam; Esc fecha e devolve o foco ao ⋯;
 * Tab fecha e segue; o toque fora fecha (`pointerdown`, como o `Seletor`). O menu é `position: fixed`
 * para o `overflow` do painel não o cortar, e por isso fecha ao rolar e ao redimensionar.
 *
 * Dentro de uma linha clicável da `Tabela`, o ⋯ e os itens são `button` e o contêiner é
 * `[role="menu"]`: os três estão no `CONTROLE` dela, e o clique neles não abre o registro.
 */
export function MenuDaLinha({ nome, itens, focoDeRetorno }: MenuDaLinhaProps) {
	const [aberto, setAberto] = useState(false)
	const [posicao, setPosicao] = useState<PosicaoDoMenu | null>(null)
	const raiz = useRef<HTMLDivElement>(null)
	const gatilho = useRef<HTMLButtonElement>(null)
	const lista = useRef<HTMLDivElement>(null)
	const referencias = useRef<(HTMLButtonElement | null)[]>([])
	const idDoGatilho = useId()
	const idDoMenu = useId()

	const fechar = (devolverFoco: boolean) => {
		setAberto(false)
		if (devolverFoco) gatilho.current?.focus({ preventScroll: true })
	}

	useEffect(() => {
		if (!aberto) return
		const tocouFora = (e: PointerEvent) => {
			if (!raiz.current?.contains(e.target as Node)) setAberto(false)
		}
		document.addEventListener('pointerdown', tocouFora)
		const pararDeOuvir = ouvirOQueFechaOMenu(window, () =>
			fecharPelaJanela({
				fechar: () => setAberto(false),
				gatilho: gatilho.current,
				focoDeRetorno: retorno.current,
			}),
		)
		return () => {
			document.removeEventListener('pointerdown', tocouFora)
			pararDeOuvir()
		}
	}, [aberto])

	// a posição sai do ⋯ e da altura do menu antes da pintura; aberto, o menu acompanha o ⋯ se ele andar
	useLayoutEffect(() => {
		if (!aberto) return
		const doGatilho = gatilho.current?.getBoundingClientRect()
		const doMenu = lista.current?.getBoundingClientRect()
		if (!doGatilho || !doMenu) return
		const posicionar = (retangulo: RetanguloDoGatilho) => {
			const { clientWidth, clientHeight } = document.documentElement
			setPosicao(posicaoDoMenu(retangulo, doMenu.height, { largura: clientWidth, altura: clientHeight }))
		}
		posicionar(doGatilho)
		return acompanharOGatilho(
			{
				ler: () => gatilho.current?.getBoundingClientRect(),
				recalcular: posicionar,
				agendar: passo => window.requestAnimationFrame(passo),
				cancelar: id => window.cancelAnimationFrame(id),
			},
			doGatilho,
		)
	}, [aberto])

	useEffect(() => {
		if (aberto) referencias.current[0]?.focus({ preventScroll: true })
	}, [aberto])

	// o ⋯ desmonta (a linha saiu da leitura) com o foco nele ou no menu aberto: o foco vai à região da lista
	const abertoAgora = useRef(aberto)
	abertoAgora.current = aberto
	const retorno = useRef(focoDeRetorno)
	retorno.current = focoDeRetorno
	useLayoutEffect(
		() => () =>
			focoAoSairDaLeitura(
				{ aberto: abertoAgora.current, gatilhoComFoco: document.activeElement === gatilho.current },
				retorno.current,
			),
		[],
	)

	const aoTeclar = (evento: KeyboardEvent<HTMLDivElement>) => {
		const atual = referencias.current.indexOf(document.activeElement as HTMLButtonElement)
		const acao = teclaNoMenu(evento.key, Math.max(atual, 0), itens.length)
		if (acao.tipo === 'nada') return
		if (acao.tipo === 'fechar') {
			// Tab segue o caminho natural do foco; Esc não deixa o navegador fazer mais nada
			if (acao.devolverFoco) evento.preventDefault()
			fechar(acao.devolverFoco)
			return
		}
		evento.preventDefault()
		referencias.current[acao.indice]?.focus({ preventScroll: true })
	}

	return (
		<div ref={raiz} className="dwhub-menu-da-linha">
			<button
				ref={gatilho}
				id={idDoGatilho}
				type="button"
				className="dwhub-menu-da-linha-gatilho"
				data-slot="menu-da-linha"
				aria-label={`Mais ações para ${nome}`}
				aria-haspopup="menu"
				aria-expanded={aberto}
				aria-controls={aberto ? idDoMenu : undefined}
				onClick={() => setAberto(a => !a)}
				onKeyDown={evento => {
					if (evento.key === 'ArrowDown' && !aberto) {
						evento.preventDefault()
						setAberto(true)
					}
				}}
			>
				<Ellipsis size={18} aria-hidden />
			</button>
			{aberto ? (
				<ItensDoMenu
					ref={lista}
					id={idDoMenu}
					rotuladoPor={idDoGatilho}
					itens={itens}
					referencias={referencias}
					posicao={posicao}
					aoTeclar={aoTeclar}
					aoEscolher={item =>
						escolherNoMenu(item, { fechar: () => setAberto(false), gatilho: gatilho.current })
					}
				/>
			) : null}
		</div>
	)
}
