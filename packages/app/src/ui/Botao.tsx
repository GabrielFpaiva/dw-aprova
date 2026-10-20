import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react'

export type Variante = 'primario' | 'secundario' | 'bloqueado'

/** `C2 · Botao` (`YNOPv`), `C2 · Botao Secundario` (`vrLoE`) e `C2 · Botao Bloqueado` (`NFhlI`): 342 × 60, raio 14. */
const ESTILO: Record<Variante, string> = {
	primario: 'bg-cta text-surface',
	// o pen pede 1,5 de borda, fora da escala: 2 é o token mais perto (achado contra o pen)
	secundario: 'border-2 border-ink bg-navy-soft text-ink',
	bloqueado: 'bg-border text-ink-mute',
}
const BASE = 'flex w-full items-center justify-center rounded-campo font-bold text-campo'

/** 60 de altura, ou 52 no `compacto` (os dois botões dentro do cartão do aviso de visita, `t31Avs`). */
const altura = (compacto: boolean) => (compacto ? 'h-13' : 'h-15')

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
	ocupado?: boolean
	variante?: Variante
	compacto?: boolean
}

/**
 * Ocupado é `aria-busy` com o clique ignorado, e bloqueado é `aria-disabled`: nunca o `disabled` nativo, que tira o
 * foco do botão no meio da ação (revisar-pr §6). A trava contra o segundo toque é do `useAcaoUnica`, na rota.
 */
export function Botao({
	ocupado = false,
	variante = 'primario',
	compacto = false,
	onClick,
	children,
	className = '',
	...resto
}: Props) {
	const bloqueado = variante === 'bloqueado'
	return (
		<button
			type="button"
			aria-busy={ocupado || undefined}
			aria-disabled={bloqueado || undefined}
			onClick={e => {
				if (ocupado || bloqueado) return e.preventDefault()
				onClick?.(e)
			}}
			className={`${BASE} ${altura(compacto)} ${ESTILO[variante]} aria-busy:opacity-70 ${className}`}
			{...resto}
		>
			{children}
		</button>
	)
}

/** O mesmo visual, para o que sai do app (o WhatsApp da DW). */
export function BotaoLink({
	variante = 'primario',
	className = '',
	children,
	...resto
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variante?: Variante }) {
	return (
		<a className={`${BASE} ${altura(false)} ${ESTILO[variante]} ${className}`} {...resto}>
			{children}
		</a>
	)
}
