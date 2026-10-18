'use client'

import type { LucideIcon } from 'lucide-react'
import { type HTMLMotionProps, motion, useIsPresent, useReducedMotionConfig } from 'motion/react'
import { type ReactNode, type Ref, type RefObject, useEffect, useId, useRef } from 'react'
import { MOVIMENTO_DO_CARTAO, MOVIMENTO_DO_FUNDO, semDeslize } from '@/lib/hub/movimento'
import { Botao } from './Botao'
import { useCoberto } from './cobertura'

export type TomDoIcone = 'navy' | 'warn' | 'green' | 'danger'

export interface DialogoProps {
	/** Onde o pen põe o diálogo (`data-topo`); cada valor tem a sua regra em `catalogo.css`. */
	topo: number
	icone: LucideIcon
	tom: TomDoIcone
	titulo: string
	subtitulo: string
	primario: {
		rotulo: string
		icone: LucideIcon
		desabilitado?: boolean
		/** A ação do primário em andamento: anel girando no botão (`Botao carregando`). */
		carregando?: boolean
		/** Por que o primário está desligado (vai no `title`). */
		dica?: string
		aoClicar?: () => void
	}
	aoCancelar?: () => void
	/** O texto do botão secundário. "Fechar" no diálogo que só mostra um resultado (o link do convite). */
	rotuloDoCancelar?: string
	/**
	 * Enquanto a ação roda, o diálogo não fecha: Cancelar desliga e o Esc não faz nada. Fechar no meio
	 * de um envio deixaria a tela sem saber como ele terminou.
	 */
	bloqueado?: boolean
	/** A mensagem de erro da API, acima do rodapé. */
	erro?: string
	/** Onde o foco cai ao fechar se quem abriu saiu da página (`FocoDoDialogo.focoDeRetorno`). */
	focoDeRetorno?: () => HTMLElement | null
	/**
	 * O corpo rola também no desktop. O diálogo de formulário longo (o "Novo lead") passa da janela de
	 * 900 px, e sem isso o rodapé ficava fora, sem rolagem. Os do pen cabem e não precisam.
	 */
	rolavel?: boolean
	children: ReactNode
}

/** O que recebe foco dentro do diálogo, na ordem do Tab. */
const FOCAVEIS =
	'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]'

interface Parada {
	tagName: string
	type?: string
	name?: string
	checked?: boolean
}

const radioDoGrupo = (el: Parada): el is Parada & { name: string } =>
	el.tagName === 'INPUT' && el.type === 'radio' && !!el.name

/**
 * Os focáveis na ordem em que o Tab para. Um grupo de radio é uma parada só, no marcado (ou no primeiro,
 * sem marcado): com a finalidade "Outro" da C07, o Shift+Tab saía do diálogo pelo radio marcado, que não
 * era o primeiro da lista (review da task 46).
 */
export function paradasDoTab<T extends Parada>(lista: readonly T[]): T[] {
	const paradaDoGrupo = new Map<string, T>()
	for (const el of lista) {
		if (!radioDoGrupo(el)) continue
		const atual = paradaDoGrupo.get(el.name)
		if (!atual || (el.checked && !atual.checked)) paradaDoGrupo.set(el.name, el)
	}
	return lista.filter(el => !radioDoGrupo(el) || paradaDoGrupo.get(el.name) === el)
}

/** O foco está nesta parada: no próprio elemento ou, num grupo de radio, em qualquer radio dele. */
export function naParada(ativo: Parada | null, parada: Parada): boolean {
	if (ativo === parada) return true
	return !!ativo && radioDoGrupo(ativo) && radioDoGrupo(parada) && ativo.name === parada.name
}

export interface FocoDoDialogo {
	/** O que o Esc faz: o botão secundário do diálogo ("Cancelar", "Voltar"…). */
	aoCancelar?: () => void
	/** Com a ação em andamento, o Esc não fecha: fechar no meio de um envio deixa a tela sem saber o fim. */
	bloqueado?: boolean
	/** Os focáveis do Tab, quando o diálogo tem outros (o visualizador: o `iframe`). */
	focaveis?: string
	/** Onde o foco entra ao abrir; sem isto, no próprio cartão (`tabIndex={-1}`). */
	focoInicial?: RefObject<HTMLElement | null>
	/**
	 * Onde o foco cai ao fechar quando quem abriu saiu da página: a ação tirou a linha (ou o botão dela) da
	 * lista relida, e o foco ia para o body (revisão da PR B, task 101). A tela passa a região da lista
	 * (`tabIndex={-1}`); sem isto, o primeiro focável do conteúdo da tela (`primeiroFocavelDaTela`).
	 */
	focoDeRetorno?: () => HTMLElement | null
}

interface Focavel {
	isConnected: boolean
	focus(opcoes?: FocusOptions): void
}

/**
 * Para onde o foco volta ao fechar: a quem abriu, se ele continua na página; senão ao retorno que a tela
 * passou e, sem ele, ao primeiro focável da tela. Separado do hook para o teste não precisar de DOM.
 */
export function paraOndeOFocoVolta<T extends Focavel>(
	antes: T | null,
	{ retorno, primeiroDaTela }: { retorno?: () => T | null; primeiroDaTela?: () => T | null },
): T | null {
	if (antes?.isConnected) return antes
	return retorno?.() ?? primeiroDaTela?.() ?? null
}

/**
 * O primeiro focável do conteúdo da tela, fora de qualquer diálogo (o que fecha ainda está na página,
 * saindo). O Hub não tem `main`: o conteúdo é o `.dwhub-tela-corpo` do `TelaHub`, abaixo da navbar.
 */
function primeiroFocavelDaTela(): HTMLElement | null {
	const conteudo = document.querySelector('main') ?? document.querySelector('.dwhub-tela-corpo')
	if (!conteudo) return null
	for (const el of conteudo.querySelectorAll<HTMLElement>(FOCAVEIS)) {
		if (!el.closest('.dwhub-fundo-escurecido, [inert]')) return el
	}
	return null
}

/**
 * O que o `aria-modal` promete (lista do `revisar-pr`, seção 6), para o `Dialogo` e para os diálogos
 * feitos à mão (a casca da negociação, a visita, a liberação, a unidade tomada, o download da C07, a
 * desativação; task 46): o foco entra no diálogo ao abrir e volta a quem abriu ao fechar, Tab e
 * Shift+Tab ficam dentro dele, e o Esc cancela, menos com a ação em andamento.
 *
 * O foco entra no próprio diálogo, e não no primeiro campo: um campo focado acende o anel de
 * `:focus-visible` e mudaria a captura da régua em toda story de diálogo aberto. Aberto debaixo da
 * splash (o F5 em `?registrar=1`), o diálogo está inerte e não recebe foco: pega quando ela sai. Saindo
 * (a animação de saída), o diálogo já fechou: o foco volta na hora, e o Esc e o Tab são da tela.
 */
export function useFocoDoDialogo(
	dialogo: RefObject<HTMLElement | null>,
	{ aoCancelar, bloqueado, focaveis = FOCAVEIS, focoInicial, focoDeRetorno }: FocoDoDialogo = {},
): void {
	const coberto = useCoberto()
	const presente = useIsPresent()
	// numa ref, e não nas dependências: a função nasce a cada render, e o efeito refocaria o diálogo
	const retorno = useRef(focoDeRetorno)
	retorno.current = focoDeRetorno
	useEffect(() => {
		if (coberto || !presente) return
		const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null
		// sem rolar a página: o diálogo está num fundo fixo, e o `focus()` padrão rolava a tela de trás até a
		// altura dele (757 px na B05 a 390 px), deixando a lista fora do lugar ao fechar (task 100)
		;(focoInicial?.current ?? dialogo.current)?.focus({ preventScroll: true })
		return () =>
			paraOndeOFocoVolta(antes, {
				retorno: retorno.current,
				primeiroDaTela: primeiroFocavelDaTela,
			})?.focus({ preventScroll: true })
	}, [coberto, presente, dialogo, focoInicial])

	useEffect(() => {
		// debaixo da splash, o Esc não fecha o que ninguém vê
		if (coberto || !presente) return
		const aoTeclar = (evento: KeyboardEvent) => {
			if (evento.key === 'Escape') {
				if (!bloqueado) aoCancelar?.()
				return
			}
			if (evento.key !== 'Tab' || !dialogo.current) return
			const lista = paradasDoTab([...dialogo.current.querySelectorAll<HTMLElement>(focaveis)])
			const primeiro = lista[0]
			const ultimo = lista.at(-1)
			if (!primeiro || !ultimo) return
			const ativo = document.activeElement instanceof HTMLElement ? document.activeElement : null
			const dentro = dialogo.current.contains(ativo)
			if (evento.shiftKey && (naParada(ativo, primeiro) || !dentro)) {
				evento.preventDefault()
				ultimo.focus()
			} else if (!evento.shiftKey && (naParada(ativo, ultimo) || !dentro)) {
				evento.preventDefault()
				primeiro.focus()
			}
		}
		document.addEventListener('keydown', aoTeclar)
		return () => document.removeEventListener('keydown', aoTeclar)
	}, [aoCancelar, bloqueado, coberto, presente, dialogo, focaveis])
}

/** Os ids do título e do subtítulo de um diálogo: próprios, para dois diálogos não disputarem o mesmo. */
export function useIdsDoDialogo(): { titulo: string; subtitulo: string } {
	const id = useId()
	return { titulo: `${id}-titulo`, subtitulo: `${id}-subtitulo` }
}

/**
 * A casca dos diálogos do Hub (rH3fM), corpo com gap 16, como nos diálogos do titular e no C07. Nasceu com os
 * pedidos do titular (`admin/DialogosDoPedido.tsx`) e passou a ser de todos na fase 1E, com os
 * diálogos da negociação do corretor. O foco, o Tab e o Esc são do `useFocoDoDialogo`.
 *
 * Entra com o fundo em fade e o cartão subindo 12 px, e sai do mesmo jeito ao contrário
 * (`lib/hub/movimento.ts`). A saída precisa de um `AnimatePresence` em volta de quem abre o diálogo;
 * sem ele o diálogo só some. Nas stories o `MotionConfig skipAnimations` desliga isso, e a régua mede o
 * estado final.
 */
export function Dialogo(props: DialogoProps) {
	const Icone = props.icone
	const dialogo = useRef<HTMLDivElement>(null)
	const { aoCancelar, bloqueado } = props
	// ids próprios: dois diálogos na página (ou um que abre sobre outro) não disputam o mesmo título
	const ids = useIdsDoDialogo()
	useFocoDoDialogo(dialogo, { aoCancelar, bloqueado, focoDeRetorno: props.focoDeRetorno })

	return (
		<FundoDoDialogo topo={props.topo}>
			<CartaoDoDialogo
				ref={dialogo}
				className="dwhub-dialogo"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				aria-busy={props.primario.carregando || undefined}
				tabIndex={-1}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom={props.tom === 'navy' ? undefined : props.tom}>
						<Icone size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>{props.titulo}</h2>
						<p id={ids.subtitulo}>{props.subtitulo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo" data-rolavel={props.rolavel || undefined}>
					{props.children}
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" desabilitado={bloqueado} aoClicar={props.aoCancelar}>
						{props.rotuloDoCancelar ?? 'Cancelar'}
					</Botao>
					<Botao
						variante="primario"
						icone={props.primario.icone}
						desabilitado={props.primario.desabilitado}
						carregando={props.primario.carregando}
						dica={props.primario.dica}
						aoClicar={props.primario.aoClicar}
					>
						{props.primario.rotulo}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}

/**
 * O fundo escurecido de todo diálogo do Hub, também dos feitos à mão (os da negociação, a visita, a
 * unidade tomada…), que antes apareciam e sumiam secos. Na saída ele fica inerte e fora da árvore de
 * acessibilidade: o fade de 140 ms não segura o clique na tela nem responde a um leitor de tela.
 */
export function FundoDoDialogo({
	topo,
	className,
	children,
}: {
	topo?: number | string
	className?: string
	children: ReactNode
}) {
	const presente = useIsPresent()
	return (
		<motion.div
			className={className ? `dwhub-fundo-escurecido ${className}` : 'dwhub-fundo-escurecido'}
			data-topo={topo}
			data-saindo={presente ? undefined : ''}
			inert={!presente || undefined}
			aria-hidden={presente ? undefined : true}
			{...MOVIMENTO_DO_FUNDO}
		>
			{children}
		</motion.div>
	)
}

/**
 * O cartão de todo diálogo do Hub: sobe 12 px ao entrar e desce 8 px ao sair (`MOVIMENTO_DO_CARTAO`).
 * Com o movimento reduzido, só esmaece (`semDeslize`).
 */
export function CartaoDoDialogo({ ref, ...props }: HTMLMotionProps<'div'> & { ref?: Ref<HTMLDivElement> }) {
	const reduzido = useReducedMotionConfig()
	return <motion.div ref={ref} {...(reduzido ? CARTAO_SEM_DESLIZE : MOVIMENTO_DO_CARTAO)} {...props} />
}

const CARTAO_SEM_DESLIZE = semDeslize(MOVIMENTO_DO_CARTAO)
