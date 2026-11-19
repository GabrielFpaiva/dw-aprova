import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react'

export type Variante = 'primario' | 'secundario' | 'bloqueado'

/** `C2 · Botao` (`YNOPv`), `C2 · Botao Secundario` (`vrLoE`) e `C2 · Botao Bloqueado` (`NFhlI`): 342 × 60, raio 14. */
const ESTILO: Record<Variante, string> = {
	primario: 'bg-green-dark text-surface',
	// o pen pede 1,5 de borda, fora da escala: 2 é o token mais perto (achado contra o pen)
	secundario: 'border-2 border-ink bg-navy-soft text-ink',
	bloqueado: 'bg-border text-ink-mute',
}
const BASE = 'flex w-full items-center justify-center rounded-campo font-bold'

/**
 * O tamanho do botão. Nos cartões da task 31 o pen põe a instância menor: `medio` são os dois do cartão do aviso de
 * visita (`t31Avs`, 52) e `pequeno` o de cada documento da 20.1 (`t31Doc`, 48, com o texto de 16).
 */
export type Tamanho = 'padrao' | 'medio' | 'pequeno'
const TAMANHO: Record<Tamanho, string> = {
	padrao: 'h-15 text-campo',
	medio: 'h-13 text-campo',
	pequeno: 'h-12 text-corpo',
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
	ocupado?: boolean
	variante?: Variante
	tamanho?: Tamanho
}

/**
 * Ocupado é `aria-busy` com o clique ignorado, e bloqueado é `aria-disabled`: nunca o `disabled` nativo, que tira o
 * foco do botão no meio da ação (revisar-pr §6). A trava contra o segundo toque é do `useAcaoUnica`, na rota.
 */
export function Botao({
	ocupado = false,
	variante = 'primario',
	tamanho = 'padrao',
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
			className={`${BASE} ${TAMANHO[tamanho]} ${ESTILO[variante]} aria-busy:opacity-70 ${className}`}
			{...resto}
		>
			{ocupado && (
				<span
					aria-hidden="true"
					className="mr-3 size-5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
				/>
			)}
			{children}
		</button>
	)
}

/** O mesmo visual, para o que sai do app (o WhatsApp da DW, o do corretor na 20.1). */
export function BotaoLink({
	variante = 'primario',
	tamanho = 'padrao',
	className = '',
	children,
	...resto
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variante?: Variante; tamanho?: Tamanho }) {
	return (
		<a className={`${BASE} ${TAMANHO[tamanho]} ${ESTILO[variante]} ${className}`} {...resto}>
			{children}
		</a>
	)
}
