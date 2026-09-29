'use client'

import type { LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { type ReactNode, useEffect, useId, useRef } from 'react'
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
	/**
	 * Enquanto a ação roda, o diálogo não fecha: Cancelar desliga e o Esc não faz nada. Fechar no meio
	 * de um envio deixaria a tela sem saber como ele terminou.
	 */
	bloqueado?: boolean
	/** A mensagem de erro da API, acima do rodapé. */
	erro?: string
	children: ReactNode
}

/** O que recebe foco dentro do diálogo, na ordem do Tab. */
const FOCAVEIS =
	'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]'

/**
 * A casca dos diálogos do Hub (rH3fM), corpo com gap 16, como nos diálogos do titular e no C07. Nasceu com os
 * pedidos do titular (`admin/DialogosDoPedido.tsx`) e passou a ser de todos na fase 1E, com os
 * diálogos da negociação do corretor.
 *
 * O que o `aria-modal` promete (lista do `revisar-pr`, seção 6): o foco entra no diálogo ao abrir,
 * Tab e Shift+Tab ficam dentro dele, Esc cancela, e ao fechar o foco volta para quem abriu.
 *
 * Entra com o fundo em fade e o cartão subindo 12 px com uma mola curta — o mesmo movimento do corpo
 * da `TelaHub`. Nas stories o `MotionConfig skipAnimations` desliga isso, e a régua mede o estado final.
 */
export function Dialogo(props: DialogoProps) {
	const Icone = props.icone
	const dialogo = useRef<HTMLDivElement>(null)
	const { aoCancelar, bloqueado } = props
	// ids próprios: dois diálogos na página (ou um que abre sobre outro) não disputam o mesmo título
	const id = useId()

	/**
	 * O foco entra no próprio diálogo ao abrir (o primeiro Tab já cai no primeiro controle) e volta a
	 * quem abriu ao fechar. No diálogo, e não no primeiro campo: um campo focado acende o anel de
	 * `:focus-visible` e mudaria a captura da régua em toda story de diálogo aberto.
	 *
	 * Aberto debaixo da splash (o F5 em `?registrar=1`), o diálogo está inerte e não recebe foco: pega
	 * quando ela sai. Antes, o foco ficava no `body` e o leitor de tela não anunciava o diálogo.
	 */
	const coberto = useCoberto()
	useEffect(() => {
		if (coberto) return
		const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null
		dialogo.current?.focus()
		return () => antes?.focus()
	}, [coberto])

	useEffect(() => {
		// debaixo da splash, o Esc não fecha o que ninguém vê
		if (coberto) return
		const aoTeclar = (evento: KeyboardEvent) => {
			if (evento.key === 'Escape') {
				if (!bloqueado) aoCancelar?.()
				return
			}
			if (evento.key !== 'Tab' || !dialogo.current) return
			const focaveis = [...dialogo.current.querySelectorAll<HTMLElement>(FOCAVEIS)]
			const primeiro = focaveis[0]
			const ultimo = focaveis.at(-1)
			if (!primeiro || !ultimo) return
			const dentro = dialogo.current.contains(document.activeElement)
			if (evento.shiftKey && (document.activeElement === primeiro || !dentro)) {
				evento.preventDefault()
				ultimo.focus()
			} else if (!evento.shiftKey && (document.activeElement === ultimo || !dentro)) {
				evento.preventDefault()
				primeiro.focus()
			}
		}
		document.addEventListener('keydown', aoTeclar)
		return () => document.removeEventListener('keydown', aoTeclar)
	}, [aoCancelar, bloqueado, coberto])

	return (
		<motion.div
			className="dwhub-fundo-escurecido"
			data-topo={props.topo}
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			transition={{ duration: 0.16 }}
		>
			<motion.div
				ref={dialogo}
				className="dwhub-dialogo"
				role="dialog"
				aria-modal="true"
				aria-labelledby={`${id}-titulo`}
				aria-describedby={`${id}-subtitulo`}
				aria-busy={props.primario.carregando || undefined}
				tabIndex={-1}
				initial={{ opacity: 0, y: 12, scale: 0.98 }}
				animate={{ opacity: 1, y: 0, scale: 1 }}
				transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.7 }}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom={props.tom === 'navy' ? undefined : props.tom}>
						<Icone size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={`${id}-titulo`}>{props.titulo}</h2>
						<p id={`${id}-subtitulo`}>{props.subtitulo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo">
					{props.children}
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" desabilitado={bloqueado} aoClicar={props.aoCancelar}>
						Cancelar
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
			</motion.div>
		</motion.div>
	)
}
