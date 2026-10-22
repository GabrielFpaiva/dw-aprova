import { CaretRight, type Icon } from '@phosphor-icons/react'

/**
 * `C2 · Opcao Grande` (`NVas6`): o cartão que se toca, com o ícone de 26 numa caixa `green-soft` de 54 (raio 15 no pen,
 * fora da escala: 16), o título 19/700 e o apoio 15, e a seta. A borda de 1,5 vira 2, como no `CartaoDeDocumento`.
 */
export function OpcaoGrande({
	icone: Icone,
	titulo,
	apoio,
	aoTocar,
	ocupado = false,
	andamento,
	bloqueado = false,
	descritoPor,
}: {
	icone: Icon
	titulo: string
	apoio: string
	aoTocar: () => void
	ocupado?: boolean
	/** O que o apoio diz enquanto está ocupado (ex.: "Enviando…"). Sem ele, o apoio não muda. */
	andamento?: string
	/** Sem ação até o que falta ser feito: `aria-disabled` (nunca o `disabled` nativo) e o clique ignorado. */
	bloqueado?: boolean
	/** O `id` do texto que diz por que está bloqueado. */
	descritoPor?: string
}) {
	return (
		<button
			type="button"
			aria-busy={ocupado || undefined}
			aria-disabled={bloqueado || undefined}
			aria-describedby={bloqueado ? descritoPor : undefined}
			onClick={() => {
				if (!ocupado && !bloqueado) aoTocar()
			}}
			className="flex w-full items-center gap-3.5 rounded-2xl bg-surface p-4.5 text-left outline-2 outline-divider -outline-offset-2 aria-busy:opacity-70 aria-disabled:opacity-70"
		>
			<span className="flex size-13.5 shrink-0 items-center justify-center rounded-2xl bg-green-soft">
				<Icone size={26} aria-hidden="true" className="text-green-dark" />
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.75">
				<span className="font-bold text-ink text-nome-da-pessoa leading-tight">{titulo}</span>
				<span className="text-ink-soft text-nota leading-snug">
					{ocupado && andamento ? andamento : apoio}
				</span>
			</span>
			<CaretRight weight="bold" size={22} aria-hidden="true" className="shrink-0 text-ink-mute" />
		</button>
	)
}
