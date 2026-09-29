import { motion, useReducedMotionConfig } from 'motion/react'
import { type KeyboardEvent, type ReactNode, useId } from 'react'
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

/**
 * Linha de abas com C · Aba (f89ylV): sublinhado navy de 3px na ativa. Pelo teclado, o Tab entra só na
 * aba ativa e as setas trocam de aba (anexo B de 29/09, P2 da frente N2).
 *
 * O sublinhado desliza da aba antiga para a nova (`layoutId`, como o fundo do item da navbar; anexo
 * B, P2 da frente A8). O `layoutId` é desta linha de abas: outra linha, na mesma tela ou na próxima,
 * não puxa o sublinhado desta.
 */
export function Abas({ abas, ativa, aoTrocar, children, gap = 26 }: AbasProps) {
	const sublinhado = `dwhub-aba-sublinhado-${useId()}`
	// com o movimento reduzido, sem `layoutId`: o sublinhado pula para a aba nova (ver a `Navbar`)
	const reduzido = useReducedMotionConfig()
	function aoTeclar(evento: KeyboardEvent<HTMLDivElement>) {
		const proxima = abaPelaTecla(
			abas.map(aba => aba.id),
			ativa,
			evento.key,
		)
		if (!proxima) return
		evento.preventDefault()
		aoTrocar?.(proxima)
		evento.currentTarget.querySelector<HTMLElement>(`[data-aba="${CSS.escape(proxima)}"]`)?.focus()
	}
	return (
		<div className="dwhub-abas" style={{ gap: espaco(gap) }}>
			<div
				className="dwhub-abas-lista"
				role="tablist"
				data-slot="abas"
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
