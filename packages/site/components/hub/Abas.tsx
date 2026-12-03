import { motion, useReducedMotionConfig } from 'motion/react'
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react'
import { espaco } from '@/lib/hub/escala'
import { TRANSICAO_DO_SUBLINHADO } from '@/lib/hub/movimento'

export interface Aba {
	id: string
	rotulo: string
	/** O número ao lado do rótulo ("Todos  34"). */
	contagem?: number
}

export interface AbasProps {
	abas: Aba[]
	ativa: string
	aoTrocar?: (id: string) => void
	/** O que fica à direita da linha de abas (busca, filtro). */
	children?: ReactNode
	/** Espaço entre abas: 26 no pen, 16 quando são muitas (A07). */
	gap?: 16 | 26
	/**
	 * A lista rola de lado dentro dela em qualquer largura, com a borda esmaecida (a B02 tem sete abas, que passam de
	 * 1024 px). Sem isto só rola no celular: o anel de foco das abas seria cortado onde a lista não precisa rolar.
	 */
	rolaSempre?: boolean
}

/**
 * A aba que uma tecla escolhe, no padrão ARIA de abas: setas para os lados (dando a volta), Home e
 * End. Outra tecla, `null`.
 */
export function abaPelaTecla(ids: readonly string[], atual: string, tecla: string): string | null {
	const i = ids.indexOf(atual)
	const n = ids.length
	if (n === 0) return null
	if (tecla === 'ArrowRight') return ids[(i + 1) % n] ?? null
	if (tecla === 'ArrowLeft') return ids[(i - 1 + n) % n] ?? null
	if (tecla === 'Home') return ids[0] ?? null
	if (tecla === 'End') return ids[n - 1] ?? null
	return null
}

/** A largura da borda esmaecida da lista no celular (`catalogo.css`, `--espaco-16`): a aba trazida à vista sai dela. */
const FAIXA_ESMAECIDA = 24

interface ListaRolavel {
	scrollLeft: number
	readonly clientWidth: number
	getBoundingClientRect(): { left: number }
}

interface AbaNaLista {
	getBoundingClientRect(): { left: number; width: number }
	focus(opcoes?: FocusOptions): void
}

/**
 * Traz a aba para a vista rolando só a lista (125-A, C-7): a 390 px as abas rolam de lado dentro dela. Nunca
 * `scrollIntoView`, que rolaria também a página até a lista.
 */
export function trazerAAbaAVista(lista: ListaRolavel, aba: AbaNaLista): void {
	const caixa = aba.getBoundingClientRect()
	const inicio = caixa.left - lista.getBoundingClientRect().left + lista.scrollLeft
	const fim = inicio + caixa.width
	if (inicio - FAIXA_ESMAECIDA < lista.scrollLeft) lista.scrollLeft = Math.max(0, inicio - FAIXA_ESMAECIDA)
	else if (fim + FAIXA_ESMAECIDA > lista.scrollLeft + lista.clientWidth)
		lista.scrollLeft = fim + FAIXA_ESMAECIDA - lista.clientWidth
}

/** O foco na aba escolhida pelo teclado, sem rolar a página, e a lista rolando até ela. */
export function focarAba(lista: ListaRolavel, aba: AbaNaLista): void {
	aba.focus({ preventScroll: true })
	trazerAAbaAVista(lista, aba)
}

/** De que lado a lista corta abas: ali a borda esmaece (`data-corta-antes`, `data-corta-depois`). */
export function bordasDaLista({
	scrollLeft,
	scrollWidth,
	clientWidth,
}: {
	scrollLeft: number
	scrollWidth: number
	clientWidth: number
}): { antes: boolean; depois: boolean } {
	return { antes: scrollLeft > 1, depois: scrollLeft + clientWidth < scrollWidth - 1 }
}

/**
 * Linha de abas com C · Aba (f89ylV): sublinhado navy de 3px na ativa. Pelo teclado, o Tab entra só na
 * aba ativa e as setas trocam de aba (anexo B de 29/09, P2 da frente N2).
 *
 * O sublinhado desliza da aba antiga para a nova (`layoutId`, como o fundo do item da navbar; anexo
 * B, P2 da frente A8). O `layoutId` é desta linha de abas: outra linha, na mesma tela ou na próxima,
 * não puxa o sublinhado desta.
 *
 * A 390 px a lista rola de lado dentro dela, com a borda esmaecida do lado que corta, e a aba ativa entra na vista
 * ao trocar, ou quando só a largura muda, sem rolar a página (125-A, C-7). No desktop a lista cabe e nada disso muda o
 * desenho.
 */
export function Abas({ abas, ativa, aoTrocar, children, gap = 26, rolaSempre }: AbasProps) {
	const sublinhado = `dwhub-aba-sublinhado-${useId()}`
	// com o movimento reduzido, sem `layoutId`: o sublinhado pula para a aba nova (ver a `Navbar`)
	const reduzido = useReducedMotionConfig()
	const lista = useRef<HTMLDivElement>(null)

	// a ativa (a trocada, ou a que veio pela URL) entra na vista; só rola a lista, sem foco
	useEffect(() => {
		const el = lista.current
		const aba = el?.querySelector<HTMLElement>(`[data-aba="${CSS.escape(ativa)}"]`)
		if (el && aba) trazerAAbaAVista(el, aba)
	}, [ativa])

	useEffect(() => {
		const el = lista.current
		if (!el) return
		const marcar = () => {
			const { antes, depois } = bordasDaLista(el)
			el.toggleAttribute('data-corta-antes', antes)
			el.toggleAttribute('data-corta-depois', depois)
		}
		marcar()
		el.addEventListener('scroll', marcar, { passive: true })
		const observador = new ResizeObserver(() => {
			marcar()
			// só a largura mudou (a janela estreita, o aparelho gira): a lista passa a rolar sem a ativa ter mudado, e o
			// efeito de cima não dispara de novo. Traz a ativa à vista, sem animar e sem mexer no foco.
			const aba = el.querySelector<HTMLElement>(`[data-aba="${CSS.escape(ativa)}"]`)
			if (aba) trazerAAbaAVista(el, aba)
		})
		observador.observe(el)
		return () => {
			el.removeEventListener('scroll', marcar)
			observador.disconnect()
		}
	}, [ativa])

	function aoTeclar(evento: KeyboardEvent<HTMLDivElement>) {
		const proxima = abaPelaTecla(
			abas.map(aba => aba.id),
			ativa,
			evento.key,
		)
		if (!proxima) return
		evento.preventDefault()
		aoTrocar?.(proxima)
		const aba = evento.currentTarget.querySelector<HTMLElement>(`[data-aba="${CSS.escape(proxima)}"]`)
		if (aba) focarAba(evento.currentTarget, aba)
	}
	return (
		<div className="dwhub-abas" style={{ gap: espaco(gap) }}>
			<div
				ref={lista}
				className="dwhub-abas-lista"
				role="tablist"
				data-slot="abas"
				data-rola-sempre={rolaSempre ? '' : undefined}
				style={{ gap: espaco(gap) }}
				onKeyDown={aoTrocar ? aoTeclar : undefined}
			>
				{abas.map(aba => (
					<button
						key={aba.id}
						type="button"
						role="tab"
						className="dwhub-aba"
						aria-selected={aba.id === ativa}
						tabIndex={aba.id === ativa ? 0 : -1}
						data-aba={aba.id}
						onClick={() => aoTrocar?.(aba.id)}
					>
						{aba.rotulo}
						{aba.contagem === undefined ? null : `  ${aba.contagem}`}
						{aba.id === ativa ? (
							<motion.span
								className="dwhub-aba-sublinhado"
								layoutId={reduzido ? undefined : sublinhado}
								transition={TRANSICAO_DO_SUBLINHADO}
								aria-hidden="true"
							/>
						) : null}
					</button>
				))}
			</div>
			<div className="dwhub-navbar-espaco" />
			{children}
		</div>
	)
}
