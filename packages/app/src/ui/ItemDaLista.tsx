import type { LucideIcon } from 'lucide-react'

/**
 * `C2 · Item Lista` (`FYSD8`): o ícone de 21 num círculo `navy-soft` de 44 e, a 13, o título 18/700 e o apoio
 * 16 `ink-soft`, a 3 um do outro.
 */
export function ItemDaLista({
	icone: Icone,
	titulo,
	apoio,
}: {
	icone: LucideIcon
	titulo: string
	apoio: string
}) {
	return (
		<div className="flex gap-3.25">
			<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-navy-soft text-navy">
				<Icone size={21} aria-hidden="true" />
			</span>
			<span className="flex flex-col gap-0.75 pt-0.5">
				<span className="font-bold text-campo text-ink leading-item">{titulo}</span>
				<span className="text-corpo text-ink-soft leading-aviso">{apoio}</span>
			</span>
		</div>
	)
}
