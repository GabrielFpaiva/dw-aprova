import { ChevronDown, type LucideIcon } from 'lucide-react'

export interface SeletorProps {
	icone: LucideIcon
	rotulo: string
	aoClicar?: () => void
	/** `chip`: o filtro menor da auditoria (A12 · Filtros, VyoRs) — raio 12, padding 14, texto secundário. */
	variante?: 'padrao' | 'chip'
}

/** Gatilho de filtro com seta (A01 · Filtro, XfLGW). */
export function Seletor({ icone: Icone, rotulo, aoClicar, variante = 'padrao' }: SeletorProps) {
	const chip = variante === 'chip'
	return (
		<button
			type="button"
			className="dwhub-seletor"
			data-slot="seletor"
			data-variante={variante}
			onClick={aoClicar}
		>
			<Icone className="dwhub-seletor-icone" size={chip ? 16 : 17} />
			{rotulo}
			<ChevronDown className="dwhub-seletor-seta" size={chip ? 15 : 16} />
		</button>
	)
}
